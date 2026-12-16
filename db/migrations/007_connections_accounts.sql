-- A connection no longer has to point at a repository: the Google connection
-- covers an account (Gmail and Calendar), so repo_full_name becomes optional and
-- label carries the account or address the page shows.
--
-- Apply 006 first: this file changes the table that 006 creates.

alter table connections
  alter column repo_full_name drop not null;

alter table connections
  add column if not exists label text;

comment on column connections.label is 'Account or address shown in the UI, for example the connected Google address.';

-- 006 adds this policy and grant; repeat them here so a database that ran 006
-- before that change still ends up with both. Both lines are safe to repeat.
drop policy if exists connections_app_all on public.connections;
create policy connections_app_all on public.connections
  for all
  to toby_app
  using (true)
  with check (true);

grant select, insert, update, delete on public.connections to toby_app;
