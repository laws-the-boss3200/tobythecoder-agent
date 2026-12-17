-- A stored repository belongs to the account that connected it. The original
-- table made repo_id unique across everyone, so one person's connection blocked
-- every other person from storing the same public repo. Each account now has
-- its own row: unique by (connected_by, repo_id), with queries scoped by owner.

alter table connected_repos
  drop constraint if exists connected_repos_repo_id_key;

create unique index if not exists connected_repos_owner_repo_idx
  on connected_repos (connected_by, repo_id);

create index if not exists connected_repos_owner_connected_idx
  on connected_repos (connected_by, connected_at desc);
