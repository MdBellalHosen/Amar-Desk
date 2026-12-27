-- Phase 1, part 1: Balance (M06), Attendance (M05), Tasks (M12), Dashboard settings (M01).

-- One call gives a table the Phase 0 rule: only the Admin, only with 2FA.
create function private.protect(target regclass) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('alter table %s enable row level security', target);
  execute format('revoke all on %s from anon', target);
  execute format('grant select, insert, update, delete on %s to authenticated', target);
  execute format(
    'create policy "owner with 2fa" on %s for all to authenticated
       using (user_id = (select auth.uid()) and (select private.is_owner_aal2()))
       with check (user_id = (select auth.uid()) and (select private.is_owner_aal2()))', target);
  execute format(
    'create trigger touch_updated_at before update on %s
       for each row execute function private.touch_updated_at()', target);
end;
$$;
revoke all on function private.protect(regclass) from public;

create function private.today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Dhaka')::date;
$$;
revoke all on function private.today() from public;
grant execute on function private.today() to authenticated;

-- ---------------------------------------------------------------- Balance

-- Money is always whole paisa (PRD M06). 1 taka = 100.
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  name text not null check (length(trim(name)) between 1 and 60),
  type text not null check (type in ('cash', 'bkash', 'nagad', 'bank', 'card')),
  opening_minor bigint not null default 0 check (abs(opening_minor) < 1000000000000000),
  currency text not null default 'BDT' check (currency ~ '^[A-Z]{3}$'),
  last4 text check (last4 ~ '^[0-9]{4}$'), -- the full account number is never kept
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  name text not null check (length(trim(name)) between 1 and 40),
  kind text not null check (kind in ('income', 'expense')),
  color text,
  icon text,
  sort_order smallint not null default 100,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, kind, name),
  unique (id, kind)
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  account_id uuid not null references public.accounts(id),
  type text not null check (type in
    ('income', 'expense', 'transfer_in', 'transfer_out', 'adjustment_in', 'adjustment_out')),
  amount_minor bigint not null check (amount_minor > 0 and amount_minor < 1000000000000000),
  category_id uuid,
  transfer_id uuid,
  occurred_on date not null,
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((type in ('transfer_in', 'transfer_out')) = (transfer_id is not null)),
  check (category_id is null or type in ('income', 'expense')),
  -- An expense can only have an expense category, and the same for income.
  foreign key (category_id, type) references public.categories (id, kind)
);
create index transactions_by_day on public.transactions (user_id, occurred_on desc, created_at desc);
create index transactions_by_account on public.transactions (account_id);
create index transactions_by_transfer on public.transactions (transfer_id) where transfer_id is not null;

-- A transfer is two rows: money out of one account and the same money into another.
-- Checked at commit, so half a transfer can never be saved or left behind.
create function private.check_transfer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  target uuid := coalesce(new.transfer_id, old.transfer_id);
  legs record;
begin
  select count(*) as total,
         count(*) filter (where type = 'transfer_in') as ins,
         count(*) filter (where type = 'transfer_out') as outs,
         count(distinct account_id) as accounts,
         count(distinct amount_minor) as amounts,
         count(distinct occurred_on) as days
    into legs from public.transactions where transfer_id = target;

  if legs.total <> 0 and (legs.total, legs.ins, legs.outs, legs.accounts, legs.amounts, legs.days)
       is distinct from (2::bigint, 1::bigint, 1::bigint, 2::bigint, 1::bigint, 1::bigint) then
    raise exception 'a transfer needs two matching sides' using errcode = '23514';
  end if;
  return null;
end;
$$;
revoke all on function private.check_transfer() from public;

create constraint trigger transfer_new after insert or update on public.transactions
  deferrable initially deferred for each row when (new.transfer_id is not null)
  execute function private.check_transfer();
create constraint trigger transfer_old after update or delete on public.transactions
  deferrable initially deferred for each row when (old.transfer_id is not null)
  execute function private.check_transfer();

select private.protect('public.accounts');
select private.protect('public.categories');
select private.protect('public.transactions');

-- The database adds up money, never the browser or the AI (PRD M02).
create function public.account_balances()
returns table (account_id uuid, balance_minor bigint)
language sql stable security invoker set search_path = '' as $$
  select a.id,
         (a.opening_minor
           + coalesce(sum(t.amount_minor) filter (where t.type in ('income', 'transfer_in', 'adjustment_in')), 0)
           - coalesce(sum(t.amount_minor) filter (where t.type in ('expense', 'transfer_out', 'adjustment_out')), 0)
         )::bigint
  from public.accounts a left join public.transactions t on t.account_id = a.id
  group by a.id;
$$;

-- Transfers and adjustments are neither income nor expense.
create function public.month_totals(month_start date)
returns table (income_minor bigint, expense_minor bigint)
language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(amount_minor) filter (where type = 'income'), 0)::bigint,
         coalesce(sum(amount_minor) filter (where type = 'expense'), 0)::bigint
  from public.transactions
  where occurred_on >= date_trunc('month', month_start)::date
    and occurred_on < (date_trunc('month', month_start) + interval '1 month')::date;
$$;

-- Adds a transfer, or replaces both sides of an old one.
create function public.save_transfer(
  from_account uuid, to_account uuid, amount bigint, on_date date, memo text default null, replaces uuid default null
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  pair uuid := coalesce(replaces, gen_random_uuid());
begin
  if replaces is not null then
    delete from public.transactions where transfer_id = replaces;
    if not found then raise exception 'transfer not found' using errcode = 'P0002'; end if;
  end if;
  insert into public.transactions (account_id, type, amount_minor, transfer_id, occurred_on, note) values
    (from_account, 'transfer_out', amount, pair, on_date, memo),
    (to_account, 'transfer_in', amount, pair, on_date, memo);
end;
$$;

-- ---------------------------------------------------------------- Attendance

create table public.attendance_places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  name text not null check (length(trim(name)) between 1 and 60),
  weekdays smallint[] not null default '{}' check (weekdays <@ '{0,1,2,3,4,5,6}'), -- 0 is Sunday
  sessions_per_day smallint not null default 1 check (sessions_per_day between 1 and 6),
  target_percent smallint not null default 75 check (target_percent between 1 and 100),
  count_late boolean not null default true,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  place_id uuid not null references public.attendance_places(id) on delete cascade,
  date date not null,
  session_no smallint not null default 1 check (session_no between 1 and 6),
  status text not null check (status in ('present', 'absent', 'late', 'leave', 'cancelled')),
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (place_id, date, session_no)
);

select private.protect('public.attendance_places');
select private.protect('public.attendance_records');

create function public.attendance_counts()
returns table (place_id uuid, present int, late int, absent int)
language sql stable security invoker set search_path = '' as $$
  select r.place_id,
         (count(*) filter (where r.status = 'present'))::int,
         (count(*) filter (where r.status = 'late'))::int,
         (count(*) filter (where r.status = 'absent'))::int
  from public.attendance_records r group by r.place_id;
$$;

-- ---------------------------------------------------------------- Tasks

alter table public.tasks
  add column priority smallint not null default 2 check (priority between 1 and 3), -- 1 is the highest
  add column due_on date,
  add column due_time time,
  add column repeat_rule text check (repeat_rule in ('daily', 'weekly', 'monthly', 'yearly')),
  add column repeat_anchor date, -- keeps "every 31st" on the 31st after a short month
  add column repeated_from uuid references public.tasks(id) on delete set null,
  add column subtasks jsonb not null default '[]' check (jsonb_typeof(subtasks) = 'array'),
  add column note text check (length(note) <= 2000),
  add column done_at timestamptz,
  add constraint tasks_title_length check (length(trim(title)) between 1 and 200),
  add constraint tasks_time_needs_date check (due_time is null or due_on is not null),
  add constraint tasks_repeat_needs_date check (repeat_rule is null or due_on is not null);
create index tasks_open_by_due on public.tasks (user_id, due_on) where done_at is null;

create function private.set_repeat_anchor() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.repeat_rule is null then
    new.repeat_anchor := null;
  elsif new.repeat_anchor is null
     or (tg_op = 'UPDATE' and (new.due_on, new.repeat_rule) is distinct from (old.due_on, old.repeat_rule)) then
    new.repeat_anchor := new.due_on;
  end if;
  return new;
end;
$$;
create trigger set_repeat_anchor before insert or update on public.tasks
  for each row execute function private.set_repeat_anchor();

-- The first date in the series that is later than `after`.
create function private.next_occurrence(rule text, anchor date, after date) returns date
language plpgsql immutable set search_path = '' as $$
declare
  step interval := case rule when 'yearly' then interval '1 year' else interval '1 month' end;
  n int;
  candidate date;
begin
  if after < anchor then return anchor; end if;
  if rule = 'daily' then return after + 1; end if;
  if rule = 'weekly' then return anchor + 7 * ((after - anchor) / 7 + 1); end if;

  n := extract(year from after)::int - extract(year from anchor)::int;
  if rule = 'monthly' then
    n := n * 12 + extract(month from after)::int - extract(month from anchor)::int;
  end if;
  loop
    candidate := (anchor + n * step)::date;
    exit when candidate > after;
    n := n + 1;
  end loop;
  return candidate;
end;
$$;
revoke all on function private.next_occurrence(text, date, date) from public;
grant execute on function private.next_occurrence(text, date, date) to authenticated;

-- Ticks a task off. A repeating task leaves its next one behind, with a fresh checklist.
create function public.complete_task(task_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  task public.tasks%rowtype;
begin
  select * into task from public.tasks where id = task_id and done_at is null for update;
  if not found then return; end if;
  update public.tasks set done_at = now() where id = task.id;

  if task.repeat_rule is not null then
    insert into public.tasks
      (title, priority, due_on, due_time, repeat_rule, repeat_anchor, repeated_from, subtasks, note)
    values (
      task.title, task.priority,
      private.next_occurrence(task.repeat_rule, task.repeat_anchor, greatest(task.due_on, private.today())),
      task.due_time, task.repeat_rule, task.repeat_anchor, task.id,
      (select coalesce(jsonb_agg(item || '{"done": false}'), '[]') from jsonb_array_elements(task.subtasks) item),
      task.note);
  end if;
end;
$$;

-- Undo. The next task it left behind goes away too, unless that one is already done.
create function public.reopen_task(task_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.tasks where repeated_from = task_id and done_at is null;
  update public.tasks set done_at = null where id = task_id;
end;
$$;

-- ---------------------------------------------------------------- Dashboard

alter table public.settings
  add column hide_balance boolean not null default false,
  add column dashboard_order text[] not null default '{}';

-- API functions: signed-in callers only. Row Level Security still applies inside each one.
do $$
declare
  signature text;
begin
  foreach signature in array array[
    'public.account_balances()',
    'public.month_totals(date)',
    'public.save_transfer(uuid, uuid, bigint, date, text, uuid)',
    'public.attendance_counts()',
    'public.complete_task(uuid)',
    'public.reopen_task(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;
end;
$$;
