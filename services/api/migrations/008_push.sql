-- Push: each device that wants notifications from the server (the W4 Mac app for
-- now). Synapse knows a device by its pushkey; the gateway (/_matrix/push/v1/notify)
-- looks it up here and relays the notification to that device's open stream.
create table push_devices (
  id text primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  -- The Matrix device the app signed in as.
  device_id text not null,
  platform text not null check (platform in ('mac')),
  name text,
  pushkey text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (account_id, device_id, platform)
);
create index push_devices_seen on push_devices (last_seen_at);
