-- What each person chose for an agent's abilities (AbilityChoices): ability name →
-- { enabled, plan, uses }. Abilities nobody touched aren't stored: free ones are on,
-- paid ones off until their price is accepted.
alter table agent_installs
  add column abilities jsonb not null default '{}'::jsonb;
