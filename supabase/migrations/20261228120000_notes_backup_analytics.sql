-- Phase 1, part 3: Notes (M14), Activity Log (M24), recurring entries (M06),
-- Analytics (M07), Search (M22), Backup and restore (M23).

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  title text not null default '' check (length(title) <= 200),
  body text not null default '' check (length(body) <= 100000), -- Markdown
  tags text[] not null default '{}',
  pinned_at timestamptz,
  version int not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.protect('public.notes');

-- What happened, when, and on which kind of device. Never a secret value.
-- It can be added to and read, but not changed or deleted, not even by the Admin's session.
create table public.activity_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  action text not null check (action ~ '^[a-z_]{3,40}$'),
  entity text check (length(entity) <= 100),
  device text check (length(device) <= 100),
  created_at timestamptz not null default now()
);
create index activity_newest on public.activity_log (user_id, created_at desc);
alter table public.activity_log enable row level security;
revoke all on public.activity_log from anon, authenticated;
grant select, insert on public.activity_log to authenticated;
create policy "owner with 2fa reads" on public.activity_log for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_owner_aal2()));
create policy "owner with 2fa adds" on public.activity_log for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_owner_aal2()));

alter table public.settings add column last_backup_at timestamptz;
-- True from a restore until the file itself has arrived. Such a row is never cleaned up by itself:
-- it is all that is left of the document.
alter table public.documents add column restoring boolean not null default false;

-- ---------------------------------------------------------------- recurring entries

create table public.recurring_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  type text not null check (type in ('income', 'expense')),
  account_id uuid not null references public.accounts(id),
  category_id uuid,
  amount_minor bigint not null check (amount_minor > 0 and amount_minor < 1000000000000000),
  note text check (length(note) <= 500),
  repeat_rule text not null check (repeat_rule in ('daily', 'weekly', 'monthly', 'yearly')),
  anchor date not null,
  next_on date not null check (next_on >= anchor),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (category_id, type) references public.categories (id, kind)
);
select private.protect('public.recurring_entries');

alter table public.transactions
  add column recurring_id uuid references public.recurring_entries(id) on delete set null;
create unique index transactions_once_per_recurrence
  on public.transactions (recurring_id, occurred_on) where recurring_id is not null;

-- Writes every entry that is due. Safe to call twice, and from two devices at once.
create function public.post_recurring() returns int
language plpgsql security invoker set search_path = '' as $$
declare
  entry public.recurring_entries%rowtype;
  posted int := 0;
begin
  for entry in
    select * from public.recurring_entries where next_on <= private.today() order by next_on for update
  loop
    while entry.next_on <= private.today() and posted < 1000 loop
      insert into public.transactions (account_id, type, amount_minor, category_id, occurred_on, note, recurring_id)
      values (entry.account_id, entry.type, entry.amount_minor, entry.category_id, entry.next_on, entry.note, entry.id)
      on conflict (recurring_id, occurred_on) where recurring_id is not null do nothing;
      posted := posted + 1;
      entry.next_on := private.next_occurrence(entry.repeat_rule, entry.anchor, entry.next_on);
    end loop;
    update public.recurring_entries set next_on = entry.next_on where id = entry.id;
  end loop;
  return posted;
end;
$$;

-- ---------------------------------------------------------------- analytics

create function private.signed_amount(type text, amount bigint) returns bigint
language sql immutable set search_path = '' as $$
  select case when type in ('income', 'transfer_in', 'adjustment_in') then amount else -amount end;
$$;
revoke all on function private.signed_amount(text, bigint) from public;
grant execute on function private.signed_amount(text, bigint) to authenticated;

-- Total balance at the end of each day.
create function public.daily_balance(from_date date, to_date date)
returns table (day date, balance_minor bigint)
language sql stable security invoker set search_path = '' as $$
  with changes as (
    select occurred_on, sum(private.signed_amount(type, amount_minor)) as amount
    from public.transactions where occurred_on <= to_date group by occurred_on
  ), start as (
    select coalesce((select sum(opening_minor) from public.accounts), 0)
         + coalesce((select sum(amount) from changes where occurred_on < from_date), 0) as amount
  )
  select days.day::date,
         (start.amount + coalesce(sum(changes.amount) over (order by days.day), 0))::bigint
  from generate_series(from_date, least(to_date, from_date + 3700), interval '1 day') as days(day)
  cross join start
  left join changes on changes.occurred_on = days.day::date
  order by 1;
$$;

create function public.money_by_month(from_date date, to_date date)
returns table (month date, income_minor bigint, expense_minor bigint)
language sql stable security invoker set search_path = '' as $$
  select months.month::date,
         coalesce(sum(t.amount_minor) filter (where t.type = 'income'), 0)::bigint,
         coalesce(sum(t.amount_minor) filter (where t.type = 'expense'), 0)::bigint
  from generate_series(date_trunc('month', from_date), date_trunc('month', to_date), interval '1 month') as months(month)
  left join public.transactions t
    on t.occurred_on >= months.month::date and t.occurred_on < (months.month + interval '1 month')::date
  group by months.month order by 1;
$$;

create function public.spending_by_category(from_date date, to_date date)
returns table (category_id uuid, amount_minor bigint)
language sql stable security invoker set search_path = '' as $$
  select t.category_id, sum(t.amount_minor)::bigint
  from public.transactions t
  where t.type = 'expense' and t.occurred_on between from_date and to_date
  group by t.category_id order by 2 desc, 1;
$$;

create function public.attendance_by_month(place uuid, from_date date, to_date date)
returns table (month date, attended int, total int)
language sql stable security invoker set search_path = '' as $$
  select months.month::date,
         (count(*) filter (where r.status = 'present' or (r.status = 'late' and p.count_late)))::int,
         (count(*) filter (where r.status in ('present', 'late', 'absent')))::int
  from public.attendance_places p
  cross join generate_series(date_trunc('month', from_date), date_trunc('month', to_date), interval '1 month') as months(month)
  left join public.attendance_records r
    on r.place_id = p.id and r.date >= months.month::date and r.date < (months.month + interval '1 month')::date
  where p.id = place
  group by months.month order by 1;
$$;

-- ---------------------------------------------------------------- search

-- Every word must be somewhere in the text. NFKC: the same Bangla letter from two keyboards matches.
create function private.has_words(haystack text, words text[]) returns boolean
language sql immutable set search_path = '' as $$
  select bool_and(position(word in lower(normalize(haystack, NFKC))) > 0) from unnest(words) as word;
$$;
revoke all on function private.has_words(text, text[]) from public;
grant execute on function private.has_words(text, text[]) to authenticated;

-- Vault items and locked documents are not here: the database cannot read them.
create function public.search_all(query text)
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

-- ---------------------------------------------------------------- backup and restore

-- How many rows each kind of data has. The backup test compares these numbers.
create function public.data_counts() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'accounts', (select count(*) from public.accounts),
    'categories', (select count(*) from public.categories),
    'recurring_entries', (select count(*) from public.recurring_entries),
    'transactions', (select count(*) from public.transactions),
    'attendance_places', (select count(*) from public.attendance_places),
    'attendance_records', (select count(*) from public.attendance_records),
    'tasks', (select count(*) from public.tasks),
    'notes', (select count(*) from public.notes),
    'vault_items', (select count(*) from public.vault_items),
    'documents', (select count(*) from public.documents where uploaded_at is not null and deleted_at is null));
$$;

-- Everything the Admin has written, from one moment in time. Vault items stay encrypted as they are.
-- Left out: files in the Trash, and the Activity Log, which belongs to this database only.
create function public.export_data() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'settings', (select jsonb_build_object('theme', s.theme, 'hide_balance', s.hide_balance,
                   'dashboard_order', s.dashboard_order, 'ai_scopes', s.ai_scopes) from public.settings s),
    'accounts', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.accounts t),
    'categories', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.categories t),
    'recurring_entries', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.recurring_entries t),
    'transactions', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.transactions t),
    'attendance_places', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.attendance_places t),
    'attendance_records', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.attendance_records t),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.tasks t),
    'notes', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.notes t),
    'vault_items', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.vault_items t),
    'documents', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id' - 'storage_path' - 'restoring' order by t.created_at, t.id), '[]')
                  from public.documents t where t.uploaded_at is not null and t.deleted_at is null));
$$;

-- Puts rows back with only the columns they came with, so an old backup still fits after
-- a later migration has added new columns with defaults.
create function private.restore_rows(target regclass, items jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  columns text;
begin
  if jsonb_array_length(coalesce(items, '[]')) = 0 then return; end if;
  select string_agg(quote_ident(a.attname), ', ') into columns
  from pg_catalog.pg_attribute a
  where a.attrelid = target and a.attnum > 0 and not a.attisdropped and (items->0) ? a.attname;
  execute format('insert into %1$s (%2$s) select %2$s from jsonb_populate_recordset(null::%1$s, $1)', target, columns)
    using items;
end;
$$;
revoke all on function private.restore_rows(regclass, jsonb) from public;
grant execute on function private.restore_rows(regclass, jsonb) to authenticated;

-- Fills an empty database from a backup, all or nothing. It never touches existing data.
-- The vault keys come from the backup too, because its vault items open only with those.
-- Documents wait with uploaded_at null until their files arrive.
create function public.restore_data(data jsonb, master_key jsonb, recovery_key jsonb) returns void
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

do $$
declare
  signature text;
begin
  foreach signature in array array[
    'public.post_recurring()',
    'public.daily_balance(date, date)',
    'public.money_by_month(date, date)',
    'public.spending_by_category(date, date)',
    'public.attendance_by_month(uuid, date, date)',
    'public.search_all(text)',
    'public.data_counts()',
    'public.export_data()',
    'public.restore_data(jsonb, jsonb, jsonb)'
  ] loop
    execute format('revoke all on function %s from public, anon', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;
end;
$$;
