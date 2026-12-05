-- The agents you add are yours: the name, gender and picture you give them
-- ({ name?, gender?, avatarUrl? }, AgentPersona). Others see them where your
-- agent takes part ("Leo · Ohad's Artist").
alter table agent_installs
  add column persona jsonb not null default '{}'::jsonb;
