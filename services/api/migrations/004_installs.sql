-- Agent installs grow up: what someone pays, the settings they chose for the
-- agent and whom it may contact for them. Plus outreach grants: short-lived
-- permission slips an agent gets before inviting someone on a person's behalf.

alter table agent_installs
  add column status text not null default 'active' check (status in ('active', 'trial', 'past_due', 'canceled')),
  -- InstallPlan for paid agents (null when free).
  add column plan jsonb,
  -- Non-secret settings: { key: value }.
  add column settings jsonb not null default '{}'::jsonb,
  -- Secret settings: { key: AES-256-GCM sealed value }. Only the agent sees them in clear.
  add column secrets jsonb not null default '{}'::jsonb,
  -- AgentPermissions.
  add column permissions jsonb not null default '{}'::jsonb,
  add column updated_at timestamptz not null default now();

create table agent_outreach_grants (
  id text not null,
  agent_id text not null references agents(id) on delete cascade,
  -- The person the agent acts for.
  account_id uuid not null references accounts(id) on delete cascade,
  -- A person's or agent's mxid, or a group's room id.
  target text not null,
  kind text not null check (kind in ('person', 'agent', 'group')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (id, target)
);
create index agent_outreach_lookup on agent_outreach_grants (agent_id, target, expires_at);
