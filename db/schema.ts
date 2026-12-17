/**
 * The one definition of Toby's task store.
 *
 * `db/migrations/002_coder_tasks.sql` is generated from this file by
 * `scripts/sync-schema.mjs` (run `pnpm db:schema`), and `lib/db.ts` applies the
 * same string on first use, so the migration and the runtime can never drift.
 * Change the schema here and nowhere else.
 */
export const SCHEMA_SQL = `-- Chat sessions saved by the web chat. One row per eve session the user starts.
create table if not exists chat_sessions (
  id text primary key,
  title text not null,
  user_email text,
  created_at timestamptz not null default now()
);

create index if not exists chat_sessions_user_created_idx
  on chat_sessions (user_email, created_at desc);

create table if not exists tasks (
  id text primary key,
  session_id text,
  user_email text not null,
  mode text not null check (mode in ('build', 'repo')),
  prompt text not null,
  status text not null default 'running'
    check (status in ('running', 'verified', 'needs_attention', 'cancelled')),
  summary text,
  preview_url text,
  pr_url text,
  branch text,
  retry_count integer not null default 0,
  cost_cents integer not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tasks_user_created_idx
  on tasks (user_email, created_at desc);

-- Append only: the sequence number is chosen by the writer and replays in order.
create table if not exists task_events (
  task_id text not null references tasks (id) on delete cascade,
  sequence integer not null,
  type text not null,
  message text not null,
  payload jsonb,
  created_at timestamptz not null default now(),
  primary key (task_id, sequence)
);

create table if not exists test_runs (
  id text primary key,
  task_id text not null references tasks (id) on delete cascade,
  loop integer not null check (loop between 1 and 8),
  passed integer not null default 0 check (passed >= 0),
  failed integer not null default 0 check (failed >= 0),
  error_summary text,
  created_at timestamptz not null default now()
);

create index if not exists test_runs_task_loop_idx
  on test_runs (task_id, loop);

-- A receipt exists only for a finished task. verified is true only when the final
-- test run passed with zero failures.
create table if not exists receipts (
  task_id text primary key references tasks (id) on delete cascade,
  share_token text not null unique,
  verified boolean not null,
  summary text not null,
  screenshots jsonb not null default '[]'::jsonb,
  duration_seconds integer,
  created_at timestamptz not null default now()
);

-- One row per finished build: what was estimated, what actually ran, and the
-- measured cause of the gap. The next estimate is the median of these rows.
create table if not exists build_timings (
  id text primary key,
  task_type text not null check (task_type in ('build', 'repo')),
  prompt text not null,
  estimate_seconds integer check (estimate_seconds >= 0),
  actual_seconds integer not null check (actual_seconds >= 0),
  difference_seconds integer,
  cause text not null,
  steps jsonb not null default '[]'::jsonb,
  step_count integer not null default 0 check (step_count >= 0),
  failed_steps integer not null default 0 check (failed_steps >= 0),
  user_email text,
  created_at timestamptz not null default now()
);

create index if not exists build_timings_type_created_idx
  on build_timings (task_type, created_at desc);

-- Repositories connected from GitHub into the storage centre. repo_id is
-- GitHub's numeric id; each account stores its own row for a repo, so the
-- uniqueness is per owner rather than global.
create table if not exists connected_repos (
  id text primary key,
  repo_id bigint not null,
  owner text not null,
  name text not null,
  full_name text not null,
  default_branch text,
  description text,
  language text,
  html_url text not null,
  private boolean not null default false,
  pushed_at timestamptz,
  connected_by text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists connected_repos_connected_idx
  on connected_repos (connected_at desc);

create unique index if not exists connected_repos_owner_repo_idx
  on connected_repos (connected_by, repo_id);

create index if not exists connected_repos_owner_connected_idx
  on connected_repos (connected_by, connected_at desc);

alter table chat_sessions enable row level security;
alter table tasks enable row level security;
alter table task_events enable row level security;
alter table test_runs enable row level security;
alter table receipts enable row level security;
alter table build_timings enable row level security;
alter table connected_repos enable row level security;

comment on table receipts is 'Share token is random and unguessable; revoking a receipt link deletes the share token.';`;

/**
 * Every table this app reads or writes. The readiness probe reports the schema
 * as missing until all of them exist, so chat history cannot look healthy while
 * its table is absent.
 */
export const SCHEMA_TABLES = [
  "chat_sessions",
  "tasks",
  "task_events",
  "test_runs",
  "receipts",
  "build_timings",
  "connected_repos",
] as const;
