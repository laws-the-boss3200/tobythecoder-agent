/**
 * Text files Toby writes in a chat workspace, so the owner can view and
 * download them later from Projects. Server-only: RLS is enabled with no
 * public policies, matching the other private tables.
 */
export const WORKSPACE_FILES_SQL = `
create table if not exists workspace_files (
  id text primary key,
  session_id text not null,
  file_path text not null,
  content text not null,
  size_bytes integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, file_path)
);

create index if not exists workspace_files_session_idx on workspace_files (session_id);

alter table workspace_files enable row level security;
`;
