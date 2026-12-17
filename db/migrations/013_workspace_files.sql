-- Workspace files written by Toby in a chat, listed on Projects for the owner
-- to view and download. Server-only: RLS is on and no client policy is added.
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
