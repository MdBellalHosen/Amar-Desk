-- Phase 1, part 2: Password Vault (M03) and Documents (M04).

-- Everything about a vault item is inside the ciphertext, the site name too.
-- The browser picks the id, because the id and version are part of what is authenticated (PRD 6.4).
create table public.vault_items (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id),
  ciphertext text not null check (length(ciphertext) between 24 and 100000),
  iv text not null check (length(iv) = 16),
  version int not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.protect('public.vault_items');

create table public.documents (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id),
  storage_path text not null unique,
  mode text not null check (mode in ('normal', 'locked')),
  category text not null check (category in
    ('nid', 'passport', 'bank', 'certificate', 'study', 'medical', 'receipt', 'photo', 'other')),
  folder text check (length(trim(folder)) between 1 and 60),
  size bigint not null check (size > 0 and size <= 20 * 1024 * 1024),
  expires_on date,

  -- Normal documents: readable by the Admin's session.
  title text check (length(trim(title)) between 1 and 200),
  mime_type text,
  tags text[] not null default '{}',

  -- Locked documents: title, type and tags are encrypted, and so is the file.
  file_iv text check (length(file_iv) = 16),
  meta_ciphertext text check (length(meta_ciphertext) between 24 and 20000),
  meta_iv text check (length(meta_iv) = 16),
  version int not null default 1 check (version >= 1),

  uploaded_at timestamptz, -- null while the file is still on its way
  deleted_at timestamptz,  -- in the Trash since
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  check (storage_path = user_id::text || '/' || id::text),
  -- A locked document can never carry its name in plain text, not even by mistake.
  check (case mode
    when 'normal' then title is not null and mime_type is not null
      and file_iv is null and meta_ciphertext is null and meta_iv is null
    else title is null and mime_type is null and tags = '{}'
      and file_iv is not null and meta_ciphertext is not null and meta_iv is not null
  end)
);
create index documents_newest on public.documents (user_id, created_at desc);
select private.protect('public.documents');

-- Encryption adds 16 bytes, so a locked file of exactly 20 MB needs a little more room.
-- The 20 MB rule itself is the check on documents.size.
update storage.buckets set file_size_limit = 21 * 1024 * 1024 where id = 'documents';

-- For the storage meter. Files in the Trash still take up space.
create function public.documents_usage() returns table (bytes bigint)
language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(size), 0)::bigint from public.documents;
$$;
revoke all on function public.documents_usage() from public, anon;
grant execute on function public.documents_usage() to authenticated;

-- A photo of the receipt for an income or an expense (M06).
alter table public.transactions
  add column receipt_id uuid references public.documents(id) on delete set null;
create index transactions_by_receipt on public.transactions (receipt_id) where receipt_id is not null;
