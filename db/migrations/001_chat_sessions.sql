-- Chat sessions saved by the web chat. One row per eve session the user starts.
create table if not exists chat_sessions (
  id text primary key,
  title text not null,
  user_email text,
  created_at timestamptz not null default now()
);

create index if not exists chat_sessions_user_created_idx
  on chat_sessions (user_email, created_at desc);
