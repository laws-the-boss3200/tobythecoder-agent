-- One row per integration a signed-in person connected. For now a connection
-- points at one repository, so repo_full_name is required; provider_account is
-- the account on that service (for GitHub, the login).
--
-- Row level security is on, and one policy plus one grant let the app role
-- through. The app connects as toby_app, which does not own this table, so
-- without them row level security returns no rows and refuses every insert.
-- Matching the other tables, no other role gets anything.
--
-- The app treats a missing table as "not set up yet" and never creates it at
-- runtime, so this file is the single place the table is defined.

create table if not exists connections (
  id text primary key,
  user_email text not null,
  provider text not null,
  provider_account text,
  repo_full_name text not null,
  created_at timestamptz not null default now()
);

create index if not exists connections_user_email_idx
  on connections (user_email);

alter table connections enable row level security;

-- Written to run them again: the drop makes the create safe on a database that
-- already has the policy, and the grant adds nothing when it is already held.
drop policy if exists connections_app_all on public.connections;
create policy connections_app_all on public.connections
  for all
  to toby_app
  using (true)
  with check (true);

grant select, insert, update, delete on public.connections to toby_app;

comment on table connections is 'Integrations a person connected; one repository per connection.';
