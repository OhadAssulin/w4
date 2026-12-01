-- Friends, requests, blocks, invite links and contact-lookup budgets.

create table friend_requests (
  id uuid primary key default gen_random_uuid(),
  from_account uuid not null references accounts(id) on delete cascade,
  to_account uuid not null references accounts(id) on delete cascade,
  message text not null default '',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_account <> to_account)
);
create unique index friend_requests_one_pending on friend_requests (from_account, to_account) where status = 'pending';
create index friend_requests_incoming on friend_requests (to_account) where status = 'pending';

-- Symmetric: one row per direction, so "my friends" is a single index scan.
create table friendships (
  account_id uuid not null references accounts(id) on delete cascade,
  friend_id uuid not null references accounts(id) on delete cascade,
  dm_room_id text,
  created_at timestamptz not null default now(),
  primary key (account_id, friend_id),
  check (account_id <> friend_id)
);

create table blocks (
  blocker_id uuid not null references accounts(id) on delete cascade,
  blocked_id uuid not null references accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked on blocks (blocked_id);

-- Invite tokens are stored hashed: a database leak doesn't leak working links.
create table invites (
  token_hash text primary key,
  inviter_id uuid not null references accounts(id) on delete cascade,
  room_id text,
  room_name text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index invites_inviter on invites (inviter_id, created_at desc);

create table invite_redemptions (
  token_hash text not null references invites(token_hash) on delete cascade,
  account_id uuid not null references accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (token_hash, account_id)
);

-- Daily budget of contact hashes per account (slows down enumeration).
create table contact_lookup_usage (
  account_id uuid not null references accounts(id) on delete cascade,
  day date not null,
  hashes int not null default 0,
  primary key (account_id, day)
);
