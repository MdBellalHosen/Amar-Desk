-- Phase 3: Goals (M11), Habits (M16), Journal (M17), Contacts (M18), Bookmarks (M19), Learning (M20).

-- ---------------------------------------------------------------- goals

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  title text not null check (length(trim(title)) between 1 and 100),
  kind text not null check (kind in ('money', 'count')), -- money: whole paisa. count: books, kilometres
  unit text check (length(trim(unit)) between 1 and 20),
  target bigint not null check (target > 0 and target < 1000000000000000),
  current bigint not null default 0 check (current >= 0 and current < 1000000000000000),
  due_on date,
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind = 'count' or unit is null)
);
select private.protect('public.goals');

-- Adds to what is there now, not to what an old page shows. A minus takes it back.
create function public.add_to_goal(goal uuid, amount bigint) returns void
language sql security invoker set search_path = '' as $$
  update public.goals set current = greatest(0, current + amount) where id = goal;
$$;

-- ---------------------------------------------------------------- habits

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  name text not null check (length(trim(name)) between 1 and 60),
  frequency text not null check (frequency in ('daily', 'weekly')),
  times_per_week smallint not null default 1 check (times_per_week between 1 and 7), -- only for a weekly habit
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.protect('public.habits');

create table public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  habit_id uuid not null references public.habits(id) on delete cascade,
  date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (habit_id, date)
);
create index habit_logs_by_day on public.habit_logs (user_id, date);
select private.protect('public.habit_logs');

-- The Sunday that a day's week starts on.
create function private.week_of(day date) returns date
language sql immutable set search_path = '' as $$
  select day - extract(dow from day)::int;
$$;

-- A streak counts days, or for a weekly habit the weeks that reached their number.
-- Today, or this week, can still be done, so an empty one does not end the streak yet.
create function public.habit_stats()
returns table (habit_id uuid, current_streak int, best_streak int)
language sql stable security invoker set search_path = '' as $$
  with kept as (
    select h.id, l.date as period, 1 as step
    from public.habits h join public.habit_logs l on l.habit_id = h.id
    where h.frequency = 'daily'
    union all
    select h.id, private.week_of(l.date), 7
    from public.habits h join public.habit_logs l on l.habit_id = h.id
    where h.frequency = 'weekly'
    group by h.id, private.week_of(l.date) having count(*) >= h.times_per_week
  ),
  -- Days in a row minus their row number give the same date, so each run gets a name of its own.
  runs as (
    select k.id, k.period, k.period - k.step * (row_number() over (partition by k.id order by k.period))::int as run from kept k
  ),
  lengths as (select r.id, r.run, max(r.period) as last, count(*)::int as days from runs r group by r.id, r.run)
  select h.id,
         coalesce(max(n.days) filter (where n.last >=
           case h.frequency when 'daily' then private.today() - 1 else private.week_of(private.today()) - 7 end), 0),
         coalesce(max(n.days), 0)
  from public.habits h left join lengths n on n.id = h.id
  group by h.id;
$$;

-- What was done on each day, for the ticks and the heatmap. One row a day, so a long time stays short.
create function public.habit_days(from_date date, to_date date)
returns table (day date, habit_ids uuid[])
language sql stable security invoker set search_path = '' as $$
  select l.date, array_agg(l.habit_id order by l.habit_id)
  from public.habit_logs l where l.date between from_date and to_date
  group by l.date order by l.date;
$$;

-- ---------------------------------------------------------------- journal

-- Encrypted in the browser with the Vault Key, like a vault item. Only the date is readable here.
create table public.journal_entries (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id),
  entry_date date not null,
  ciphertext text not null check (length(ciphertext) between 24 and 200000),
  iv text not null check (length(iv) = 16),
  version int not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, entry_date)
);
select private.protect('public.journal_entries');

-- ---------------------------------------------------------------- contacts

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  name text not null check (length(trim(name)) between 1 and 80),
  phone text check (phone ~ '^[0-9+*#() -]{3,30}$'),
  relation text check (length(trim(relation)) between 1 and 40),
  birth_month smallint,
  birth_day smallint,
  birth_year smallint check (birth_year between 1900 and 2200), -- often not known
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((birth_month is null) = (birth_day is null)),
  check (birth_year is null or birth_month is not null),
  -- make_date fails for a day that does not exist. 2000 is a leap year, so 29 February is fine.
  check (birth_month is null or make_date(coalesce(birth_year, 2000), birth_month, birth_day) is not null)
);
select private.protect('public.contacts');

-- 29 February is kept on the 28th in the other years.
create function private.birthday_in(year int, birth_month int, birth_day int) returns date
language sql immutable set search_path = '' as $$
  select least(make_date(year, birth_month, 1) + birth_day - 1,
               (make_date(year, birth_month, 1) + interval '1 month')::date - 1);
$$;

-- ---------------------------------------------------------------- bookmarks

create table public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  url text not null check (url ~ '^https?://' and length(url) <= 2000),
  title text not null check (length(trim(title)) between 1 and 300),
  tags text[] not null default '{}',
  read_at timestamptz, -- null: still to read
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, url)
);
select private.protect('public.bookmarks');

-- ---------------------------------------------------------------- learning

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  title text not null check (length(trim(title)) between 1 and 120),
  url text check (url ~ '^https?://' and length(url) <= 500),
  lessons_total int check (lessons_total between 1 and 10000), -- null: no fixed number
  lessons_before int not null default 0 check (lessons_before between 0 and 10000), -- done before the app
  note text check (length(note) <= 500),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (lessons_total is null or lessons_before <= lessons_total)
);
select private.protect('public.courses');

create table public.study_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  course_id uuid not null references public.courses(id) on delete cascade,
  studied_on date not null,
  minutes int not null check (minutes between 0 and 1440),
  lessons int not null default 0 check (lessons between 0 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (minutes > 0 or lessons > 0)
);
create index study_logs_by_course on public.study_logs (course_id);
select private.protect('public.study_logs');

create function public.course_stats()
returns table (course_id uuid, lessons_done int, minutes_total int, minutes_week int)
language sql stable security invoker set search_path = '' as $$
  select c.id,
         (c.lessons_before + coalesce(sum(s.lessons), 0))::int,
         coalesce(sum(s.minutes), 0)::int,
         coalesce(sum(s.minutes) filter (where s.studied_on >= private.week_of(private.today())), 0)::int
  from public.courses c left join public.study_logs s on s.course_id = c.id
  group by c.id;
$$;

-- The row lock means two taps cannot finish more lessons than the course has.
create function public.log_study(course uuid, minutes int, lessons int, on_date date) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  item public.courses%rowtype;
begin
  select * into item from public.courses c where c.id = course for update;
  if not found then raise exception 'course not found' using errcode = 'P0002'; end if;
  if item.lessons_before + lessons
       + (select coalesce(sum(s.lessons), 0) from public.study_logs s where s.course_id = item.id) > item.lessons_total then
    raise exception 'more lessons than the course has' using errcode = 'P0001';
  end if;
  insert into public.study_logs (course_id, studied_on, minutes, lessons)
  values (item.id, on_date, log_study.minutes, log_study.lessons);
end;
$$;

-- ---------------------------------------------------------------- calendar and reminders know birthdays and goals

create or replace function public.calendar_events(from_date date, to_date date)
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
  select 'birthday', c.id, c.name, happens.day, null, null, false
  from public.contacts c
  cross join generate_series(extract(year from from_date)::int, extract(year from to_date)::int) as years(year)
  cross join lateral (select private.birthday_in(years.year, c.birth_month, c.birth_day) as day) as happens
  where c.birth_month is not null and happens.day between from_date and to_date
  union all
  select 'goal', g.id, g.title, g.due_on, null, null, g.current >= g.target
  from public.goals g where g.due_on between from_date and to_date
  union all
  select 'class', p.id, p.name, days.day::date, null, null, false
  from public.attendance_places p
  cross join generate_series(
    greatest(from_date, (p.created_at at time zone 'Asia/Dhaka')::date), to_date, interval '1 day') as days(day)
  where p.archived_at is null and extract(dow from days.day)::smallint = any (p.weekdays);
$$;

alter table public.reminders drop constraint reminders_source_type_check;
alter table public.reminders add constraint reminders_source_type_check
  check (source_type in ('task', 'bill', 'loan', 'expiry', 'document', 'birthday', 'daily'));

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
    union all
    -- Last year too: on 1 January the birthday of 31 December is still less than a day ago.
    select c.user_id, 'birthday', c.id, c.name, private.birthday_in(years.year, c.birth_month, c.birth_day), array[0]
    from public.contacts c
    cross join generate_series(extract(year from private.today())::int - 1, extract(year from private.today())::int) as years(year)
    where c.birth_month is not null
  ) as dated
  cross join lateral (select distinct days from unnest(dated.days_before) as days) as before
  cross join lateral (
    select (dated.due_on - before.days + time '09:00') at time zone 'Asia/Dhaka' as remind_at) as moment
  where moment.remind_at between now() - interval '1 day' and now();
$$;

-- ---------------------------------------------------------------- search and backup know the new tables
-- The journal is in the backup, still encrypted. It is not in the search: the database cannot read it.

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
    (select 'goal', g.id, g.title, null, g.due_on
     from input, public.goals g
     where private.has_words(concat_ws(' ', g.title, g.note), words)
     order by g.created_at desc limit 20)
    union all
    (select 'habit', h.id, h.name, null, null
     from input, public.habits h
     where private.has_words(h.name, words) order by h.created_at limit 20)
    union all
    (select 'contact', c.id, c.name, concat_ws(', ', c.relation, c.phone), null
     from input, public.contacts c
     where private.has_words(concat_ws(' ', c.name, c.phone, c.relation, c.note), words)
     order by c.name limit 20)
    union all
    (select 'bookmark', m.id, m.title, m.url, null
     from input, public.bookmarks m
     where private.has_words(concat_ws(' ', m.title, m.url, array_to_string(m.tags, ' ')), words)
     order by m.created_at desc limit 20)
    union all
    (select 'course', o.id, o.title, o.note, null
     from input, public.courses o
     where private.has_words(concat_ws(' ', o.title, o.note), words)
     order by o.created_at desc limit 20)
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
    'goals', (select count(*) from public.goals),
    'habits', (select count(*) from public.habits),
    'habit_logs', (select count(*) from public.habit_logs),
    'journal_entries', (select count(*) from public.journal_entries),
    'contacts', (select count(*) from public.contacts),
    'bookmarks', (select count(*) from public.bookmarks),
    'courses', (select count(*) from public.courses),
    'study_logs', (select count(*) from public.study_logs),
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
    'goals', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.goals t),
    'habits', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.habits t),
    'habit_logs', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.habit_logs t),
    'journal_entries', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.journal_entries t),
    'contacts', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.contacts t),
    'bookmarks', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.bookmarks t),
    'courses', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.courses t),
    'study_logs', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]') from public.study_logs t),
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
  perform private.restore_rows('public.goals', data->'goals');
  perform private.restore_rows('public.habits', data->'habits');
  perform private.restore_rows('public.habit_logs', data->'habit_logs');
  perform private.restore_rows('public.journal_entries', data->'journal_entries');
  perform private.restore_rows('public.contacts', data->'contacts');
  perform private.restore_rows('public.bookmarks', data->'bookmarks');
  perform private.restore_rows('public.courses', data->'courses');
  perform private.restore_rows('public.study_logs', data->'study_logs');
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
    'public.add_to_goal(uuid, bigint)',
    'public.habit_stats()',
    'public.habit_days(date, date)',
    'public.course_stats()',
    'public.log_study(uuid, int, int, date)',
    'private.week_of(date)',
    'private.birthday_in(int, int, int)'
  ] loop
    execute format('revoke all on function %s from public, anon', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;
end;
$$;

-- What the cron needs for a birthday. (A new Supabase project gives its secret key all tables anyway.)
grant select (id, user_id, name, birth_month, birth_day) on public.contacts to service_role;
grant execute on function private.birthday_in(int, int, int) to service_role;
