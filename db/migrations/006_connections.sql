-- One row per integration a signed-in person connected. For now a connection
-- points at one repository, so repo_full_name is required; provider_account is
-- the account on that service (for GitHub, the login).
--
-- Row level security is on and no policy is granted, matching the other tables:
-- only the server's own connection (the table owner) reads or writes these rows.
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

comment on table connections is 'Integrations a person connected; one repository per connection.';
