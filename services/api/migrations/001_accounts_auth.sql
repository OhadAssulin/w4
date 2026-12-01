-- Accounts, sign-in identities and short-lived auth artefacts.

create table accounts (
  id uuid primary key default gen_random_uuid(),
  -- Matrix localpart: "u" + 10 base32 chars. Never changes.
  localpart text not null unique,
  user_id text not null unique,
  display_name text not null default '',
  handle text,
  avatar_url text,
  bio text not null default '',
  -- Primary verified contacts, shown to the owner only.
  email text,
  phone text,
  discoverable boolean not null default true,
  onboarded boolean not null default false,
  personal_agent_room_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index accounts_handle_unique on accounts (lower(handle)) where handle is not null;
create index accounts_handle_prefix on accounts (lower(handle) text_pattern_ops) where handle is not null;
create index accounts_display_name_prefix on accounts (lower(display_name) text_pattern_ops);
create index accounts_email on accounts (email) where email is not null;

-- One row per way of signing in (email, phone, Google, Apple).
create table identities (
  id bigint generated always as identity primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  provider text not null check (provider in ('email', 'phone', 'google', 'apple')),
  subject text not null,
  email text,
  email_verified boolean not null default false,
  -- Peppered contact hash (see @w4/events contacts.ts) for discovery.
  contact_hash text,
  contact_pepper_id text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  unique (provider, subject)
);
create index identities_account on identities (account_id);
create index identities_verified_email on identities (email) where email_verified;
create index identities_contact_hash on identities (contact_hash) where contact_hash is not null;

-- 6-digit sign-in codes. Stored as HMACs, never in the clear.
create table auth_codes (
  id bigint generated always as identity primary key,
  channel text not null check (channel in ('email', 'phone')),
  target text not null,
  -- null when an external verifier (Twilio Verify) owns the code
  code_hash text,
  attempts int not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index auth_codes_target on auth_codes (channel, target, created_at desc);

-- One-time codes handed to the desktop app (magic links, OIDC callbacks).
create table exchange_codes (
  code_hash text primary key,
  kind text not null check (kind in ('magic_link', 'oidc')),
  auth_code_id bigint references auth_codes(id) on delete cascade,
  identity jsonb,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

-- In-flight OIDC authorisation requests (state, nonce, PKCE verifier).
create table oidc_sessions (
  state_hash text primary key,
  provider text not null,
  code_verifier text not null,
  nonce text not null,
  redirect text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
