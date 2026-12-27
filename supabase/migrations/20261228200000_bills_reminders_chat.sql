-- Phase 2, part 1: Bills (M10), reminders and notifications (M13), AI Chat (M02).

-- ---------------------------------------------------------------- bills

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  name text not null check (length(trim(name)) between 1 and 80),
  amount_minor bigint not null check (amount_minor > 0 and amount_minor < 1000000000000000),
  cycle text not null check (cycle in ('weekly', 'monthly', 'yearly')),
  anchor date not null, -- keeps "every 31st" on the 31st after a short month
  next_due_on date not null check (next_due_on >= anchor),
  account_id uuid references public.accounts(id),
  category_id uuid references public.categories(id),
  remind_days int check (remind_days between 0 and 30), -- null: no reminder
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.protect('public.bills');

alter table public.transactions
  add column bill_id uuid references public.bills(id) on delete set null,
  add column bill_due_on date;
-- One bill, one due date, one payment: a double tap cannot pay twice.
create unique index transactions_once_per_bill
  on public.transactions (bill_id, bill_due_on) where bill_id is not null;

-- "Paid": writes the expense and moves the bill to its next date, both or neither.
create function public.pay_bill(bill uuid, due date, account uuid, amount bigint, paid_on date) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  item public.bills%rowtype;
begin
  select * into item from public.bills where id = bill and next_due_on = due for update;
  if not found then
    raise exception 'this bill is already paid' using errcode = 'P0001';
  end if;
  insert into public.transactions (account_id, type, amount_minor, category_id, occurred_on, note, bill_id, bill_due_on)
  values (account, 'expense', amount, item.category_id, paid_on, item.name, item.id, due);
  update public.bills set next_due_on = private.next_occurrence(cycle, anchor, due) where id = item.id;
end;
$$;

-- Undo, only for the payment that moved the bill to where it is now.
create function public.unpay_bill(bill uuid, due date) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.bills set next_due_on = due
  where id = bill and due >= anchor and next_due_on = private.next_occurrence(cycle, anchor, due);
  if not found then
    raise exception 'a later payment exists' using errcode = 'P0001';
  end if;
  delete from public.transactions where bill_id = bill and bill_due_on = due;
end;
$$;

-- ---------------------------------------------------------------- reminders and notifications

-- What has been sent. The unique index is what stops the same reminder from going out twice.
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  source_type text not null check (source_type in ('task', 'bill', 'daily')),
  source_id uuid,
  remind_at timestamptz not null,
  sent_at timestamptz not null default now()
);
create unique index reminders_only_once
  on public.reminders (user_id, source_type, source_id, remind_at) nulls not distinct;
alter table public.reminders enable row level security;
revoke all on public.reminders from anon, authenticated;
grant select on public.reminders to authenticated;
create policy "owner with 2fa reads" on public.reminders for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_owner_aal2()));

-- One row per device that said yes to notifications.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 80 and 100),
  auth text not null check (length(auth) between 20 and 30),
  device text check (length(device) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.protect('public.push_subscriptions');

-- Everything whose moment has come. A task rings at its own time, and is no use hours later.
-- A bill rings at 9 in the morning, some days before and again on the last day, until it is paid.
create function private.due_reminders()
returns table (user_id uuid, source_type text, source_id uuid, remind_at timestamptz, title text, due_on date)
language sql stable set search_path = '' as $$
  select t.user_id, 'task', t.id, (t.due_on + t.due_time) at time zone 'Asia/Dhaka', t.title, t.due_on
  from public.tasks t
  where t.done_at is null and t.due_time is not null
    and (t.due_on + t.due_time) at time zone 'Asia/Dhaka' between now() - interval '1 hour' and now()
  union all
  select b.user_id, 'bill', b.id, moment.remind_at, b.name, b.next_due_on
  from public.bills b
  cross join lateral (select distinct days from unnest(array[b.remind_days, 0]) as days) as before
  cross join lateral (
    select (b.next_due_on - before.days + time '09:00') at time zone 'Asia/Dhaka' as remind_at) as moment
  where b.remind_days is not null and moment.remind_at between now() - interval '1 day' and now();
$$;

-- Asked by the database's own cron every minute, so the app is called only when there is something to send.
create function private.reminders_waiting() returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.push_subscriptions) and exists (
    select 1 from private.due_reminders() d
    where not exists (
      select 1 from public.reminders r
      where r.user_id = d.user_id and r.source_type = d.source_type
        and r.source_id = d.source_id and r.remind_at = d.remind_at));
$$;

-- Marks what is due as sent and hands it over. Two calls at once never get the same reminder.
create function public.claim_reminders()
returns table (id uuid, source_type text, title text, due_on date)
language sql volatile security invoker set search_path = '' as $$
  with due as materialized (select * from private.due_reminders()),
  claimed as (
    insert into public.reminders (user_id, source_type, source_id, remind_at)
    select d.user_id, d.source_type, d.source_id, d.remind_at from due d
    on conflict do nothing
    returning reminders.id, reminders.source_type, reminders.source_id, reminders.remind_at
  )
  select c.id, c.source_type, d.title, d.due_on
  from claimed c
  join due d on d.source_type = c.source_type and d.source_id = c.source_id and d.remind_at = c.remind_at;
$$;

-- No device could be reached: the next minute may try again.
create function public.release_reminders(ids uuid[]) returns void
language sql security invoker set search_path = '' as $$
  delete from public.reminders where id = any(ids);
$$;

-- The morning message, once a day. Gives no row the second time, or when there is nothing to say.
create function public.claim_daily()
returns table (id uuid, tasks_today int, tasks_late int, bills_today int, bills_late int)
language plpgsql security invoker set search_path = '' as $$
declare
  owner uuid := (select s.user_id from public.push_subscriptions s limit 1);
  today date := private.today();
  claimed uuid;
begin
  delete from public.reminders r where r.sent_at < now() - interval '60 days';
  if owner is null then return; end if;

  insert into public.reminders (user_id, source_type, remind_at)
  values (owner, 'daily', today::timestamp at time zone 'Asia/Dhaka')
  on conflict do nothing returning reminders.id into claimed;
  if claimed is null then return; end if;

  return query
  select claimed, counted.* from (
    select (select count(*) from public.tasks t where t.done_at is null and t.due_on = today)::int as a,
           (select count(*) from public.tasks t where t.done_at is null and t.due_on < today)::int as b,
           (select count(*) from public.bills i where i.next_due_on = today)::int as c,
           (select count(*) from public.bills i where i.next_due_on < today)::int as d
  ) as counted
  where counted.a + counted.b + counted.c + counted.d > 0;
end;
$$;

-- ---------------------------------------------------------------- AI chat

create table public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  title text not null check (length(title) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.protect('public.chat_threads');

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  thread_id uuid not null references public.chat_threads(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(content) <= 20000),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now()
);
create index chat_messages_in_order on public.chat_messages (thread_id, created_at);
select private.protect('public.chat_messages');

-- What the AI would like to write. Nothing is written until the Admin taps the card,
-- and only one tap can turn "waiting" into "saved".
create table public.chat_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  kind text not null check (kind in ('entry', 'attendance', 'task', 'task_done', 'bill_paid')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  status text not null default 'waiting' check (status in ('waiting', 'saved', 'dismissed')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now()
);
create index chat_proposals_of_message on public.chat_proposals (message_id);
select private.protect('public.chat_proposals');

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  date date not null default private.today(),
  model text not null check (length(model) between 1 and 100),
  requests int not null default 0,
  tokens int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date, model)
);
select private.protect('public.ai_usage');

-- Counts one request before it is made. Null means the day's limit is reached.
create function public.count_ai_request(model_name text, daily_limit int) returns int
language sql security invoker set search_path = '' as $$
  insert into public.ai_usage as u (model, requests)
  select model_name, 1 where daily_limit > 0
  on conflict (user_id, date, model) do update set requests = u.requests + 1 where u.requests < daily_limit
  returning requests;
$$;
create function public.add_ai_tokens(model_name text, amount int) returns void
language sql security invoker set search_path = '' as $$
  update public.ai_usage set tokens = tokens + greatest(amount, 0) where model = model_name and date = private.today();
$$;

-- The database itself knows only these. Vault, locked documents and the journal cannot be switched on.
alter table public.settings add constraint settings_ai_scopes_known
  check (ai_scopes <@ array['money', 'attendance', 'tasks', 'bills', 'notes', 'documents']);

-- Income and expense between two days, added up by the database and not by the AI (PRD M02).
create function public.money_totals(from_date date, to_date date)
returns table (income_minor bigint, expense_minor bigint, entries bigint)
language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(amount_minor) filter (where type = 'income'), 0)::bigint,
         coalesce(sum(amount_minor) filter (where type = 'expense'), 0)::bigint,
         count(*) filter (where type in ('income', 'expense'))
  from public.transactions where occurred_on between from_date and to_date;
$$;

-- ---------------------------------------------------------------- search and backup know about bills

create or replace function public.search_all(query text)
returns table (kind text, id uuid, title text, detail text, happened_on date)
language sql stable security invoker set search_path = '' as $$
  with input as (
    select regexp_split_to_array(trim(lower(normalize(left(query, 200), NFKC))), '\s+') as words
    where trim(query) <> ''
  ),
  found as (
    (select 'transaction' as kind, t.id, coalesce(c.name, t.type) as title,
            concat_ws(', ', a.name, t.note) || '|' || t.type || '|' || t.amount_minor as detail,
            t.occurred_on as happened_on
     from input, public.transactions t
     join public.accounts a on a.id = t.account_id
     left join public.categories c on c.id = t.category_id
     where t.type <> 'transfer_in'
       and private.has_words(concat_ws(' ', c.name, t.note, a.name, trim_scale(t.amount_minor / 100.0)), words)
     order by t.occurred_on desc, t.created_at desc limit 20)
    union all
    (select 'task', t.id, t.title, case when t.done_at is null then null else 'done' end, t.due_on
     from input, public.tasks t
     where private.has_words(concat_ws(' ', t.title, t.note, t.subtasks::text), words)
     order by t.done_at is not null, t.created_at desc limit 20)
    union all
    (select 'bill', b.id, b.name, b.amount_minor::text, b.next_due_on
     from input, public.bills b
     where private.has_words(concat_ws(' ', b.name, b.note), words)
     order by b.next_due_on limit 20)
    union all
    (select 'note', n.id, n.title, left(n.body, 200), (n.updated_at at time zone 'Asia/Dhaka')::date
     from input, public.notes n
     where private.has_words(concat_ws(' ', n.title, n.body, array_to_string(n.tags, ' ')), words)
     order by n.updated_at desc limit 20)
    union all
    (select 'document', d.id, d.title, d.folder, d.expires_on
     from input, public.documents d
     where d.mode = 'normal' and d.uploaded_at is not null and d.deleted_at is null
       and private.has_words(concat_ws(' ', d.title, d.folder, array_to_string(d.tags, ' ')), words)
     order by d.created_at desc limit 20)
    union all
    (select 'place', p.id, p.name, null, null
     from input, public.attendance_places p
     where private.has_words(p.name, words) order by p.created_at limit 20)
  )
  select * from found;
$$;

create or replace function public.data_counts() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'accounts', (select count(*) from public.accounts),
    'categories', (select count(*) from public.categories),
    'recurring_entries', (select count(*) from public.recurring_entries),
    'bills', (select count(*) from public.bills),
    'transactions', (select count(*) from public.transactions),
    'attendance_places', (select count(*) from public.attendance_places),
    'attendance_records', (select count(*) from public.attendance_records),
    'tasks', (select count(*) from public.tasks),
    'notes', (select count(*) from public.notes),
    'vault_items', (select count(*) from public.vault_items),
    'documents', (select count(*) from public.documents where uploaded_at is not null and deleted_at is null));
$$;

-- Left out: files in the Trash, the Activity Log, AI chats, and devices with notifications on.
create or replace function public.export_data() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'settings', (select jsonb_build_object('theme', s.theme, 'hide_balance', s.hide_balance,
                   'dashboard_order', s.dashboard_order, 'ai_scopes', s.ai_scopes) from public.settings s),
    'accounts', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.accounts t),
    'categories', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.categories t),
    'recurring_entries', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.recurring_entries t),
    'bills', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.bills t),
    'transactions', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.transactions t),
    'attendance_places', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.attendance_places t),
    'attendance_records', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.attendance_records t),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.tasks t),
    'notes', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.notes t),
    'vault_items', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.vault_items t),
    'documents', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id' - 'storage_path' - 'restoring' order by t.created_at, t.id), '[]')
                  from public.documents t where t.uploaded_at is not null and t.deleted_at is null));
$$;

create or replace function public.restore_data(data jsonb, master_key jsonb, recovery_key jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not private.is_owner_aal2() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from jsonb_each(public.data_counts()) where value <> '0')
     or exists (select 1 from public.documents) then
    raise exception 'the database is not empty' using errcode = 'P0001';
  end if;

  perform private.restore_rows('public.accounts', data->'accounts');
  perform private.restore_rows('public.categories', data->'categories');
  perform private.restore_rows('public.recurring_entries', data->'recurring_entries');
  perform private.restore_rows('public.bills', data->'bills');
  perform private.restore_rows('public.documents', (
    select jsonb_agg(item || jsonb_build_object('storage_path', auth.uid()::text || '/' || (item->>'id'),
                                                'uploaded_at', null, 'restoring', true))
    from jsonb_array_elements(data->'documents') item));
  perform private.restore_rows('public.transactions', (
    select jsonb_agg(case when exists (select 1 from public.documents d where d.id::text = item->>'receipt_id')
                     then item else item || '{"receipt_id": null}' end)
    from jsonb_array_elements(data->'transactions') item));
  perform private.restore_rows('public.attendance_places', data->'attendance_places');
  perform private.restore_rows('public.attendance_records', data->'attendance_records');
  perform private.restore_rows('public.tasks', data->'tasks');
  perform private.restore_rows('public.notes', data->'notes');
  perform private.restore_rows('public.vault_items', data->'vault_items');

  update public.vault_keys k
  set salt = source.value->>'salt', kdf_params = source.value->'kdf_params',
      wrapped_key = source.value->>'wrapped_key', iv = source.value->>'iv'
  from (values ('master', master_key), ('recovery', recovery_key)) as source(type, value)
  where k.type = source.type;

  update public.settings s
  set theme = coalesce(data->'settings'->>'theme', s.theme),
      hide_balance = coalesce((data->'settings'->>'hide_balance')::boolean, s.hide_balance),
      dashboard_order = coalesce(array(select jsonb_array_elements_text(data->'settings'->'dashboard_order')), s.dashboard_order);
end;
$$;

-- ---------------------------------------------------------------- who may call what

do $$
declare
  signature text;
begin
  -- The signed-in Admin. Row Level Security still applies inside each one.
  foreach signature in array array[
    'public.pay_bill(uuid, date, uuid, bigint, date)',
    'public.unpay_bill(uuid, date)',
    'public.count_ai_request(text, int)',
    'public.add_ai_tokens(text, int)',
    'public.money_totals(date, date)'
  ] loop
    execute format('revoke all on function %s from public, anon', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;

  -- The cron route alone, with the secret key.
  foreach signature in array array[
    'public.claim_reminders()',
    'public.release_reminders(uuid[])',
    'public.claim_daily()',
    'private.due_reminders()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
    execute format('grant execute on function %s to service_role', signature);
  end loop;
end;
$$;
revoke all on function private.reminders_waiting() from public;
grant usage on schema private to service_role;
grant execute on function private.today() to service_role;
grant select on public.tasks, public.bills to service_role;
grant select, insert, delete on public.reminders to service_role;
grant select, delete on public.push_subscriptions to service_role;
