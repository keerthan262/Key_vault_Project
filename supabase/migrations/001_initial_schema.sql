-- KeyVault database schema
-- All user data is AES-256-GCM encrypted client-side — server sees only ciphertext.
-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- ─── Users ───────────────────────────────────────────────────────────────────
-- Stores encrypted vault key and RSA keys for family sharing.
-- Master password is NEVER stored. Vault key is wrapped with PBKDF2-derived key.

create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  encrypted_vault_key text not null,      -- AES-256-GCM wrapped vault key
  public_key text not null,               -- RSA-4096 SPKI public key (base64)
  encrypted_private_key text not null,    -- RSA private key, AES encrypted with vault key
  default_profile_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- RLS: users can only read/write their own record
alter table public.users enable row level security;

create policy "users_select_own" on public.users
  for select using (auth.uid() = id);

create policy "users_insert_own" on public.users
  for insert with check (auth.uid() = id);

create policy "users_update_own" on public.users
  for update using (auth.uid() = id);

-- ─── Profiles ─────────────────────────────────────────────────────────────────
-- Multi-account profiles (e.g. personal, work).

create table public.profiles (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.users(id) on delete cascade,
  encrypted_name text not null,    -- AES-256-GCM encrypted profile name
  color text not null default '#6366f1',
  iv text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_own" on public.profiles
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ─── Credentials ──────────────────────────────────────────────────────────────
-- Only encrypted blobs stored. Server never sees plaintext credentials.

create table public.credentials (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.users(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  encrypted_data text not null,    -- AES-256-GCM encrypted Credential JSON
  iv text not null,                -- GCM initialization vector (base64)
  domain_hash text,                -- SHA-256 of domain only — safe to store unencrypted
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.credentials enable row level security;

create policy "credentials_own" on public.credentials
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Index for fast domain-based search
create index credentials_domain_hash_idx on public.credentials(user_id, domain_hash);
create index credentials_profile_idx on public.credentials(profile_id);
create index credentials_updated_at_idx on public.credentials(user_id, updated_at desc);

-- ─── Families ─────────────────────────────────────────────────────────────────

create table public.families (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  owner_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.families enable row level security;

-- families_member_read is created after family_members table below
create policy "families_owner_write" on public.families
  for all using (auth.uid() = owner_id);

-- ─── Family Members ───────────────────────────────────────────────────────────

create table public.family_members (
  id uuid primary key default uuid_generate_v4(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null check (role in ('owner', 'member')) default 'member',
  joined_at timestamptz not null default now(),
  unique (family_id, user_id)
);

alter table public.family_members enable row level security;

-- Now safe to create — family_members table exists
create policy "families_member_read" on public.families
  for select using (
    auth.uid() = owner_id or
    exists (select 1 from public.family_members where family_id = id and user_id = auth.uid())
  );

create policy "family_members_read" on public.family_members
  for select using (
    user_id = auth.uid() or
    exists (select 1 from public.families where id = family_id and owner_id = auth.uid())
  );

-- ─── Shared Folders ───────────────────────────────────────────────────────────

create table public.shared_folders (
  id uuid primary key default uuid_generate_v4(),
  family_id uuid not null references public.families(id) on delete cascade,
  owner_id uuid not null references public.users(id),
  encrypted_name text not null,
  encrypted_folder_key jsonb not null default '{}',  -- {userId: encrypted_symmetric_key}
  created_at timestamptz not null default now()
);

alter table public.shared_folders enable row level security;

create policy "shared_folders_family_read" on public.shared_folders
  for select using (
    exists (
      select 1 from public.family_members
      where family_id = shared_folders.family_id and user_id = auth.uid()
    )
  );

create policy "shared_folders_owner_write" on public.shared_folders
  for all using (auth.uid() = owner_id);

-- ─── Activity Log ─────────────────────────────────────────────────────────────

create table public.activity_log (
  id uuid primary key default uuid_generate_v4(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references public.users(id),
  action_type text not null check (action_type in ('view', 'create', 'update', 'delete', 'share', 'revoke')),
  credential_id uuid,
  timestamp timestamptz not null default now()
);

alter table public.activity_log enable row level security;

create policy "activity_log_family_read" on public.activity_log
  for select using (
    exists (
      select 1 from public.family_members
      where family_id = activity_log.family_id and user_id = auth.uid()
    )
  );

create policy "activity_log_insert" on public.activity_log
  for insert with check (auth.uid() = user_id);

-- ─── Emergency Access ─────────────────────────────────────────────────────────

create table public.emergency_access (
  id uuid primary key default uuid_generate_v4(),
  requester_id uuid not null references public.users(id),
  grantor_id uuid not null references public.users(id),
  status text not null check (status in ('pending', 'approved', 'denied', 'expired')) default 'pending',
  wait_period_hours integer not null default 48,
  requested_at timestamptz not null default now()
  -- approval_eligible_at = requested_at + (wait_period_hours * interval '1 hour'), computed in queries
);

alter table public.emergency_access enable row level security;

create policy "emergency_access_parties" on public.emergency_access
  for all using (auth.uid() = requester_id or auth.uid() = grantor_id);

-- ─── Realtime ─────────────────────────────────────────────────────────────────

alter publication supabase_realtime add table public.credentials;
alter publication supabase_realtime add table public.activity_log;

-- ─── Updated_at trigger ───────────────────────────────────────────────────────

create or replace function handle_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger users_updated_at before update on public.users
  for each row execute function handle_updated_at();

create trigger credentials_updated_at before update on public.credentials
  for each row execute function handle_updated_at();

create trigger profiles_updated_at before update on public.profiles
  for each row execute function handle_updated_at();
