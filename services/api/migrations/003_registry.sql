-- Agent Store: agents, their credentials, installs and capabilities.

create table agents (
  id text primary key,
  -- The validated AgentManifest (publisher.verified is forced by the server).
  manifest jsonb not null,
  name text not null,
  category text not null,
  visibility text not null check (visibility in ('public', 'private')),
  runtime_type text not null check (runtime_type in ('hosted', 'webhook', 'sdk', 'mcp')),
  owner_id uuid references accounts(id) on delete set null,
  first_party boolean not null default false,
  -- Store ordering for curated (first-party) agents; lower comes first.
  rank int not null default 1000,
  -- AES-256-GCM, key derived from API_SESSION_SECRET. Webhook agents only.
  webhook_secret_enc text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Deleted agents keep their row so the id (and its Matrix user) is never reused.
  deleted_at timestamptz
);
create index agents_owner on agents (owner_id) where deleted_at is null;
create index agents_catalog on agents (category) where deleted_at is null and visibility = 'public';

create table agent_credentials (
  agent_id text primary key references agents(id) on delete cascade,
  -- sha256 of the w4at_ token; the token itself is shown once.
  token_hash text not null unique,
  created_at timestamptz not null default now()
);

create table agent_installs (
  account_id uuid not null references accounts(id) on delete cascade,
  agent_id text not null references agents(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (account_id, agent_id)
);
create index agent_installs_agent on agent_installs (agent_id);

create table capabilities (
  id text primary key,
  manifest jsonb not null,
  owner_id uuid references accounts(id) on delete set null,
  first_party boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
