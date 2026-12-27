-- Amar Desk: Phase 0 database rules (PRD 6.3).
-- Every row needs two things: the caller is the one Admin, and the session passed 2FA (aal2).

create schema if not exists private;

create table private.app_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id)
);

create function private.is_owner_aal2() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal' = 'aal2', false)
     and exists (select 1 from private.app_owner where user_id = auth.uid());
$$;

revoke all on function private.is_owner_aal2() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_owner_aal2() to authenticated;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- tasks: the pattern every later table copies. M12 adds its other columns in Phase 1.
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tasks enable row level security;
revoke all on public.tasks from anon;
grant select, insert, update, delete on public.tasks to authenticated;

create policy "owner with 2fa" on public.tasks
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_owner_aal2()))
  with check (user_id = (select auth.uid()) and (select private.is_owner_aal2()));

create trigger touch_updated_at before update on public.tasks
  for each row execute function private.touch_updated_at();

-- settings: one row for the Admin.
create table public.settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users(id),
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  timezone text not null default 'Asia/Dhaka',
  currency text not null default 'BDT',
  ai_scopes text[] not null default '{}',
  password_changed_at timestamptz,
  onboarding_done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.settings enable row level security;
revoke all on public.settings from anon;
grant select, insert, update, delete on public.settings to authenticated;

create policy "owner with 2fa" on public.settings
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_owner_aal2()))
  with check (user_id = (select auth.uid()) and (select private.is_owner_aal2()));

create trigger touch_updated_at before update on public.settings
  for each row execute function private.touch_updated_at();

-- vault_keys: the same Vault Key, wrapped once per way of opening it (PRD 6.4).
-- Only ciphertext and public parameters are stored here, base64 encoded.
create table public.vault_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  type text not null check (type in ('master', 'recovery', 'passkey')),
  salt text not null check (length(salt) >= 22),
  kdf_params jsonb not null check (jsonb_typeof(kdf_params) = 'object'),
  wrapped_key text not null check (length(wrapped_key) = 64), -- 32-byte key + 16-byte GCM tag
  iv text not null check (length(iv) = 16),                   -- 96-bit IV
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index vault_keys_one_master_and_recovery
  on public.vault_keys (user_id, type) where type in ('master', 'recovery');

alter table public.vault_keys enable row level security;
revoke all on public.vault_keys from anon;
grant select, insert, update, delete on public.vault_keys to authenticated;

create policy "owner with 2fa" on public.vault_keys
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_owner_aal2()))
  with check (user_id = (select auth.uid()) and (select private.is_owner_aal2()));

create trigger touch_updated_at before update on public.vault_keys
  for each row execute function private.touch_updated_at();

-- Tells the app which screen to show. Gives nothing away: a non-owner gets false everywhere.
create function public.session_status()
returns table (is_owner boolean, password_changed boolean, onboarding_done boolean)
language sql stable security invoker set search_path = '' as $$
  select private.is_owner_aal2(),
         coalesce(s.password_changed_at is not null, false),
         coalesce(s.onboarding_done, false)
  from (select 1) as one
  left join public.settings s on s.user_id = auth.uid();
$$;

revoke all on function public.session_status() from public, anon;
grant execute on function public.session_status() to authenticated;

-- Saves both wrapped keys and closes the setup wizard in one transaction.
-- It never replaces keys that exist: losing a Vault Key would lose the whole vault.
create function public.finish_onboarding(master_key jsonb, recovery_key jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  current_settings public.settings%rowtype;
begin
  if not private.is_owner_aal2() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select * into current_settings from public.settings where user_id = auth.uid() for update;

  if not found or current_settings.password_changed_at is null then
    raise exception 'password step is not finished' using errcode = 'P0001';
  end if;

  if current_settings.onboarding_done
     or exists (select 1 from public.vault_keys where user_id = auth.uid()) then
    raise exception 'setup is already finished' using errcode = 'P0001';
  end if;

  insert into public.vault_keys (type, salt, kdf_params, wrapped_key, iv) values
    ('master', master_key->>'salt', master_key->'kdf_params', master_key->>'wrapped_key', master_key->>'iv'),
    ('recovery', recovery_key->>'salt', recovery_key->'kdf_params', recovery_key->>'wrapped_key', recovery_key->>'iv');

  update public.settings set onboarding_done = true where user_id = auth.uid();
end;
$$;

revoke all on function public.finish_onboarding(jsonb, jsonb) from public, anon;
grant execute on function public.finish_onboarding(jsonb, jsonb) to authenticated;

-- Files: one private bucket. Path is <user id>/<file>. 20 MB per file (PRD M04).
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 20 * 1024 * 1024)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create policy "owner with 2fa" on storage.objects
  for all to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_owner_aal2())
  )
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_owner_aal2())
  );
