-- Notifications (M13) that need no key from the Admin.
-- The app makes the VAPID pair when notifications are first turned on, and the database makes the secret
-- that its own cron shows to the app. SUPABASE_SECRET_KEY, which passes every rule, is not needed any more.

create table public.push_setup (
  user_id uuid primary key default auth.uid() references auth.users(id),
  public_key text not null check (public_key ~ '^[A-Za-z0-9_-]{87}$'),
  private_key text not null check (private_key ~ '^[A-Za-z0-9_-]{43}$'),
  site_url text not null check (site_url ~ '^https?://[a-z0-9.:-]+$'), -- where the cron finds the app
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.protect('public.push_setup');

-- Never shown to any API role, not even to the Admin's session.
create table private.cron_secret (
  singleton boolean primary key default true check (singleton),
  secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into private.cron_secret default values;

-- The app calls these two for the cron, without a login. The secret is the login: without it they do nothing.
-- What is due counts as sent from here on, so two calls at once never send the same thing.
create function public.start_push(token text, morning boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  setup public.push_setup%rowtype;
  devices jsonb;
begin
  if not exists (select 1 from private.cron_secret where secret = token) then return null; end if;
  select * into setup from public.push_setup;
  if not found then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]')
    into devices from public.push_subscriptions;
  return jsonb_build_object(
    'keys', jsonb_build_object('public_key', setup.public_key, 'private_key', setup.private_key, 'site_url', setup.site_url),
    'devices', devices,
    'daily', case when morning then (select to_jsonb(d) from public.claim_daily() d) end,
    'due', case when devices = '[]' then '[]' else (select coalesce(jsonb_agg(d), '[]') from public.claim_reminders() d) end);
end;
$$;

-- failed: reminders that reached no device, so the next minute tries again. gone: devices that removed the app.
create function public.finish_push(token text, failed uuid[], gone uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.cron_secret where secret = token) then return; end if;
  delete from public.reminders where id = any(failed);
  delete from public.push_subscriptions where id = any(gone);
end;
$$;
revoke all on function public.start_push(text, boolean), public.finish_push(text, uuid[], uuid[]) from public, authenticated, service_role;
grant execute on function public.start_push(text, boolean), public.finish_push(text, uuid[], uuid[]) to anon;

-- Every minute the database looks for itself, and calls the app only when something is due.
-- The call at 7 in the morning always goes, which also keeps a free project from pausing.
create function private.schedule_push() returns void
language plpgsql set search_path = '' as $$
begin
  perform cron.schedule('amar-desk-reminders', '* * * * *', $job$
    select net.http_post(url := site_url || '/api/cron', timeout_milliseconds := 20000,
      headers := jsonb_build_object('Authorization', 'Bearer ' || secret))
    from public.push_setup, private.cron_secret where private.reminders_waiting();
  $job$);
  perform cron.schedule('amar-desk-morning', '0 1 * * *', $job$
    select net.http_post(url := site_url || '/api/cron?morning=1', timeout_milliseconds := 20000,
      headers := jsonb_build_object('Authorization', 'Bearer ' || secret))
    from public.push_setup, private.cron_secret;
  $job$);
  -- The cron keeps a diary of every run. A few days of it are enough.
  perform cron.schedule('amar-desk-cron-cleanup', '30 21 * * *', $job$
    delete from cron.job_run_details where end_time < now() - interval '3 days';
  $job$);
end;
$$;
revoke all on function private.schedule_push() from public;

do $$
begin
  -- The database in the tests has neither extension.
  if (select count(*) from pg_available_extensions where name in ('pg_cron', 'pg_net')) = 2 then
    create extension if not exists pg_cron with schema pg_catalog;
    create extension if not exists pg_net with schema extensions;
    perform private.schedule_push();
  end if;
end;
$$;
