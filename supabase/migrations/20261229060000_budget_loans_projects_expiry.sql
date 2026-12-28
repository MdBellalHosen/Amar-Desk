-- Phase 2, part 2: Budget (M08), Loans (M09), Projects (M15), Expiry (M21), Calendar (M13),
-- and Face ID for the vault (M03).

-- ---------------------------------------------------------------- budgets

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  category_id uuid not null,
  kind text not null default 'expense' check (kind = 'expense'), -- only spending has a limit
  month date not null check (extract(day from month) = 1),
  limit_minor bigint not null check (limit_minor > 0 and limit_minor < 1000000000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (category_id, month),
  foreign key (category_id, kind) references public.categories (id, kind)
);
select private.protect('public.budgets');

create function public.budget_status(month_start date)
returns table (category_id uuid, limit_minor bigint, spent_minor bigint)
language sql stable security invoker set search_path = '' as $$
  select b.category_id, b.limit_minor, coalesce(sum(t.amount_minor), 0)::bigint
  from public.budgets b
  left join public.transactions t
    on t.category_id = b.category_id and t.type = 'expense'
   and t.occurred_on >= b.month and t.occurred_on < (b.month + interval '1 month')::date
  where b.month = date_trunc('month', month_start)::date
  group by b.id;
$$;

-- From the last month that had a budget. What is already set for the new month stays as it is.
create function public.copy_budgets(to_month date) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  copied int;
begin
  insert into public.budgets (category_id, month, limit_minor)
  select b.category_id, to_month, b.limit_minor
  from public.budgets b
  join public.categories c on c.id = b.category_id and c.archived_at is null
  where b.month = (select max(month) from public.budgets where month < to_month)
  on conflict (category_id, month) do nothing;
  get diagnostics copied = row_count;
  return copied;
end;
$$;

-- ---------------------------------------------------------------- loans

-- Lent or borrowed money moves an account's balance, but it is neither income nor expense.
alter table public.transactions drop constraint transactions_type_check;
alter table public.transactions add constraint transactions_type_check check (type in
  ('income', 'expense', 'transfer_in', 'transfer_out', 'adjustment_in', 'adjustment_out', 'loan_in', 'loan_out'));

create or replace function private.signed_amount(type text, amount bigint) returns bigint
language sql immutable set search_path = '' as $$
  select case when type in ('income', 'transfer_in', 'adjustment_in', 'loan_in') then amount else -amount end;
$$;

create or replace function public.account_balances()
returns table (account_id uuid, balance_minor bigint)
language sql stable security invoker set search_path = '' as $$
  select a.id, (a.opening_minor + coalesce(sum(private.signed_amount(t.type, t.amount_minor)), 0))::bigint
  from public.accounts a left join public.transactions t on t.account_id = a.id
  group by a.id;
$$;

create table public.loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  person text not null check (length(trim(person)) between 1 and 60),
  direction text not null check (direction in ('lent', 'borrowed')), -- lent: this person owes the Admin
  amount_minor bigint not null check (amount_minor > 0 and amount_minor < 1000000000000000),
  started_on date not null,
  due_on date,
  note text check (length(note) <= 500),
  -- The entry from the day the money changed hands. None for a loan older than the app.
  transaction_id uuid unique references public.transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_on >= started_on)
);
select private.protect('public.loans');

create table public.loan_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  loan_id uuid not null references public.loans(id) on delete cascade,
  amount_minor bigint not null check (amount_minor > 0 and amount_minor < 1000000000000000),
  paid_on date not null,
  transaction_id uuid unique references public.transactions(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index loan_payments_by_loan on public.loan_payments (loan_id);
select private.protect('public.loan_payments');

create function public.loan_balances()
returns table (loan_id uuid, paid_minor bigint, left_minor bigint)
language sql stable security invoker set search_path = '' as $$
  select l.id, coalesce(sum(p.amount_minor), 0)::bigint, (l.amount_minor - coalesce(sum(p.amount_minor), 0))::bigint
  from public.loans l left join public.loan_payments p on p.loan_id = l.id
  group by l.id;
$$;

-- Adds a loan, or changes one. With an account, the money leaves or enters it in the same step.
create function public.save_loan(
  loan uuid, who text, way text, amount bigint, on_date date, due date, memo text, account uuid default null
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  item public.loans%rowtype;
  entry uuid;
begin
  if loan is null then
    if account is not null then
      insert into public.transactions (account_id, type, amount_minor, occurred_on, note)
      values (account, case way when 'lent' then 'loan_out' else 'loan_in' end, amount, on_date, who)
      returning id into entry;
    end if;
    insert into public.loans (person, direction, amount_minor, started_on, due_on, note, transaction_id)
    values (who, way, amount, on_date, due, memo, entry);
    return;
  end if;

  select * into item from public.loans where id = loan for update;
  if not found then raise exception 'loan not found' using errcode = 'P0002'; end if;
  if amount < (select coalesce(sum(p.amount_minor), 0) from public.loan_payments p where p.loan_id = item.id) then
    raise exception 'more than this is already paid back' using errcode = 'P0001';
  end if;
  update public.loans set person = who, amount_minor = amount, started_on = on_date, due_on = due, note = memo
  where id = item.id;
  update public.transactions set amount_minor = amount, occurred_on = on_date where id = item.transaction_id;
  update public.transactions set note = who
  where id = item.transaction_id
     or id in (select p.transaction_id from public.loan_payments p where p.loan_id = item.id);
end;
$$;

-- Pays back a part or all of it. The row lock means two taps cannot pay more than is left.
create function public.pay_loan(loan uuid, amount bigint, on_date date, account uuid default null) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  item public.loans%rowtype;
  entry uuid;
begin
  select * into item from public.loans where id = loan for update;
  if not found then raise exception 'loan not found' using errcode = 'P0002'; end if;
  if amount > item.amount_minor
       - (select coalesce(sum(p.amount_minor), 0) from public.loan_payments p where p.loan_id = item.id) then
    raise exception 'more than what is left' using errcode = 'P0001';
  end if;
  if account is not null then
    insert into public.transactions (account_id, type, amount_minor, occurred_on, note)
    values (account, case item.direction when 'lent' then 'loan_in' else 'loan_out' end, amount, on_date, item.person)
    returning id into entry;
  end if;
  insert into public.loan_payments (loan_id, amount_minor, paid_on, transaction_id)
  values (item.id, amount, on_date, entry);
end;
$$;

-- Takes the entry in Balance away too.
create function public.delete_loan_payment(payment uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.transactions
  where id = (select p.transaction_id from public.loan_payments p where p.id = payment);
  delete from public.loan_payments where id = payment;
end;
$$;

create function public.delete_loan(loan uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.transactions t
  where t.id in (select l.transaction_id from public.loans l where l.id = loan)
     or t.id in (select p.transaction_id from public.loan_payments p where p.loan_id = loan);
  delete from public.loans where id = loan;
end;
$$;

-- ---------------------------------------------------------------- projects

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  name text not null check (length(trim(name)) between 1 and 80),
  note text check (length(note) <= 2000),
  repo_url text check (repo_url ~ '^https?://' and length(repo_url) <= 500),
  live_url text check (live_url ~ '^https?://' and length(live_url) <= 500),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.protect('public.projects');

-- The board has three places: Todo, Doing (started_at is set) and Done (done_at is set).
alter table public.tasks
  add column project_id uuid references public.projects(id) on delete set null,
  add column started_at timestamptz;
create index tasks_by_project on public.tasks (project_id) where project_id is not null;

create function public.project_counts()
returns table (project_id uuid, todo int, doing int, done int)
language sql stable security invoker set search_path = '' as $$
  select t.project_id,
         (count(*) filter (where t.done_at is null and t.started_at is null))::int,
         (count(*) filter (where t.done_at is null and t.started_at is not null))::int,
         (count(*) filter (where t.done_at is not null))::int
  from public.tasks t where t.project_id is not null group by t.project_id;
$$;

-- As before, and now the next task stays in the same project.
create or replace function public.complete_task(task_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  task public.tasks%rowtype;
begin
  select * into task from public.tasks where id = task_id and done_at is null for update;
  if not found then return; end if;
  update public.tasks set done_at = now() where id = task.id;

  if task.repeat_rule is not null then
    insert into public.tasks
      (title, priority, due_on, due_time, repeat_rule, repeat_anchor, repeated_from, subtasks, note, project_id)
    values (
      task.title, task.priority,
      private.next_occurrence(task.repeat_rule, task.repeat_anchor, greatest(task.due_on, private.today())),
      task.due_time, task.repeat_rule, task.repeat_anchor, task.id,
      (select coalesce(jsonb_agg(item || '{"done": false}'), '[]') from jsonb_array_elements(task.subtasks) item),
      task.note, task.project_id);
  end if;
end;
$$;

create function public.move_task(task_id uuid, stage text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if stage = 'done' then
    perform public.complete_task(task_id);
    return;
  end if;
  if exists (select 1 from public.tasks where id = task_id and done_at is not null) then
    perform public.reopen_task(task_id);
  end if;
  update public.tasks set started_at = case when stage = 'doing' then coalesce(started_at, now()) end
  where id = task_id;
end;
$$;

-- ---------------------------------------------------------------- expiry

-- Things without a file: a domain, a warranty. A document keeps its own date (documents.expires_on).
create table public.expiries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  title text not null check (length(trim(title)) between 1 and 100),
  kind text not null check (kind in ('id', 'domain', 'warranty', 'licence', 'other')),
  expires_on date not null,
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.protect('public.expiries');

-- ---------------------------------------------------------------- calendar

-- Every turn of a series after one day, inside a window.
create function private.occurrences(rule text, anchor date, after date, from_date date, to_date date)
returns setof date
language plpgsql immutable set search_path = '' as $$
declare
  day date := private.next_occurrence(rule, anchor, greatest(after, from_date - 1));
begin
  while day <= to_date loop
    return next day;
    day := private.next_occurrence(rule, anchor, day);
  end loop;
end;
$$;

-- One list of everything that has a date. A locked document has no title here: only an open vault knows it.
create function public.calendar_events(from_date date, to_date date)
returns table (kind text, id uuid, title text, happens_on date, at_time time, amount_minor bigint, done boolean)
language sql stable security invoker set search_path = '' as $$
  select 'task', t.id, t.title, t.due_on, t.due_time, null::bigint, t.done_at is not null
  from public.tasks t where t.due_on between from_date and to_date
  union all
  select 'task', t.id, t.title, days.day, t.due_time, null, false
  from public.tasks t
  cross join lateral private.occurrences(
    t.repeat_rule, t.repeat_anchor, greatest(t.due_on, private.today()), from_date, to_date) as days(day)
  where t.done_at is null and t.repeat_rule is not null
  union all
  select 'bill', b.id, b.name, b.next_due_on, null, b.amount_minor, false
  from public.bills b where b.next_due_on between from_date and to_date
  union all
  select 'bill', b.id, b.name, days.day, null, b.amount_minor, false
  from public.bills b
  cross join lateral private.occurrences(b.cycle, b.anchor, b.next_due_on, from_date, to_date) as days(day)
  union all
  select 'bill', b.id, b.name, t.bill_due_on, null, t.amount_minor, true
  from public.transactions t join public.bills b on b.id = t.bill_id
  where t.bill_due_on between from_date and to_date
  union all
  select 'loan', l.id, l.person, l.due_on, null, left_over.left_minor, false
  from public.loans l join public.loan_balances() left_over on left_over.loan_id = l.id
  where left_over.left_minor > 0 and l.due_on between from_date and to_date
  union all
  select 'expiry', e.id, e.title, e.expires_on, null, null, false
  from public.expiries e where e.expires_on between from_date and to_date
  union all
  select 'document', d.id, d.title, d.expires_on, null, null, false
  from public.documents d
  where d.uploaded_at is not null and d.deleted_at is null and d.expires_on between from_date and to_date
  union all
  select 'class', p.id, p.name, days.day::date, null, null, false
  from public.attendance_places p
  cross join generate_series(
    greatest(from_date, (p.created_at at time zone 'Asia/Dhaka')::date), to_date, interval '1 day') as days(day)
  where p.archived_at is null and extract(dow from days.day)::smallint = any (p.weekdays);
$$;

-- ---------------------------------------------------------------- reminders for expiry and loans

alter table public.reminders drop constraint reminders_source_type_check;
alter table public.reminders add constraint reminders_source_type_check
  check (source_type in ('task', 'bill', 'loan', 'expiry', 'document', 'daily'));

create or replace function private.due_reminders()
returns table (user_id uuid, source_type text, source_id uuid, remind_at timestamptz, title text, due_on date)
language sql stable set search_path = '' as $$
  select t.user_id, 'task', t.id, (t.due_on + t.due_time) at time zone 'Asia/Dhaka', t.title, t.due_on
  from public.tasks t
  where t.done_at is null and t.due_time is not null
    and (t.due_on + t.due_time) at time zone 'Asia/Dhaka' between now() - interval '1 hour' and now()
  union all
  -- The rest ring at 9 in the morning, some days before their date.
  select dated.user_id, dated.source_type, dated.source_id, moment.remind_at, dated.title, dated.due_on
  from (
    select b.user_id, 'bill' as source_type, b.id as source_id, b.name as title, b.next_due_on as due_on,
           array[b.remind_days, 0] as days_before
    from public.bills b where b.remind_days is not null
    union all
    select l.user_id, 'loan', l.id, l.person, l.due_on, array[1, 0]
    from public.loans l
    where l.due_on is not null
      and l.amount_minor > (select coalesce(sum(p.amount_minor), 0) from public.loan_payments p where p.loan_id = l.id)
    union all
    select e.user_id, 'expiry', e.id, e.title, e.expires_on, array[30, 7, 1] from public.expiries e
    union all
    select d.user_id, 'document', d.id, d.title, d.expires_on, array[30, 7, 1]
    from public.documents d
    where d.expires_on is not null and d.uploaded_at is not null and d.deleted_at is null
  ) as dated
  cross join lateral (select distinct days from unnest(dated.days_before) as days) as before
  cross join lateral (
    select (dated.due_on - before.days + time '09:00') at time zone 'Asia/Dhaka' as remind_at) as moment
  where moment.remind_at between now() - interval '1 day' and now();
$$;

-- ---------------------------------------------------------------- Face ID for the vault

-- A name for each passkey, so the right one can be removed. The key itself stays inside the phone.
alter table public.vault_keys add column label text check (length(label) between 1 and 60);

-- ---------------------------------------------------------------- search and backup know the new tables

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
    (select 'loan', l.id, l.person, l.direction || '|' || (l.amount_minor - coalesce(
              (select sum(p.amount_minor) from public.loan_payments p where p.loan_id = l.id), 0)), l.due_on
     from input, public.loans l
     where private.has_words(concat_ws(' ', l.person, l.note), words)
     order by l.created_at desc limit 20)
    union all
    (select 'project', j.id, j.name, j.note, null
     from input, public.projects j
     where private.has_words(concat_ws(' ', j.name, j.note), words)
     order by j.created_at desc limit 20)
    union all
    (select 'expiry', e.id, e.title, null, e.expires_on
     from input, public.expiries e
     where private.has_words(concat_ws(' ', e.title, e.note), words)
     order by e.expires_on limit 20)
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
    'budgets', (select count(*) from public.budgets),
    'loans', (select count(*) from public.loans),
    'loan_payments', (select count(*) from public.loan_payments),
    'attendance_places', (select count(*) from public.attendance_places),
    'attendance_records', (select count(*) from public.attendance_records),
    'projects', (select count(*) from public.projects),
    'tasks', (select count(*) from public.tasks),
    'expiries', (select count(*) from public.expiries),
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
    'budgets', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.budgets t),
    'loans', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.loans t),
    'loan_payments', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.loan_payments t),
    'attendance_places', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.attendance_places t),
    'attendance_records', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.attendance_records t),
    'projects', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.projects t),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.tasks t),
    'expiries', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.expiries t),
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
  perform private.restore_rows('public.budgets', data->'budgets');
  perform private.restore_rows('public.loans', data->'loans');
  perform private.restore_rows('public.loan_payments', data->'loan_payments');
  perform private.restore_rows('public.attendance_places', data->'attendance_places');
  perform private.restore_rows('public.attendance_records', data->'attendance_records');
  perform private.restore_rows('public.projects', data->'projects');
  perform private.restore_rows('public.tasks', data->'tasks');
  perform private.restore_rows('public.expiries', data->'expiries');
  perform private.restore_rows('public.notes', data->'notes');
  perform private.restore_rows('public.vault_items', data->'vault_items');

  update public.vault_keys k
  set salt = source.value->>'salt', kdf_params = source.value->'kdf_params',
      wrapped_key = source.value->>'wrapped_key', iv = source.value->>'iv'
  from (values ('master', master_key), ('recovery', recovery_key)) as source(type, value)
  where k.type = source.type;

  -- A passkey here opens the vault that was just replaced, so it is of no use any more.
  delete from public.vault_keys where type = 'passkey';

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
    'public.budget_status(date)',
    'public.copy_budgets(date)',
    'public.loan_balances()',
    'public.save_loan(uuid, text, text, bigint, date, date, text, uuid)',
    'public.pay_loan(uuid, bigint, date, uuid)',
    'public.delete_loan_payment(uuid)',
    'public.delete_loan(uuid)',
    'public.project_counts()',
    'public.move_task(uuid, text)',
    'public.calendar_events(date, date)',
    'private.occurrences(text, date, date, date, date)'
  ] loop
    execute format('revoke all on function %s from public, anon', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;
end;
$$;

-- What the cron needs to find a date and a name, and no more.
grant select on public.loans, public.loan_payments, public.expiries to service_role;
grant select (id, user_id, title, expires_on, uploaded_at, deleted_at) on public.documents to service_role;
