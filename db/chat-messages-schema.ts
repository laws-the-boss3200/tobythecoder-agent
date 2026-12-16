/**
 * One row per chat message, owned by the signed-in user. The definition lives
 * here so the runtime can create the table on first use;
 * db/migrations/005_chat_messages.sql holds the same table plus the row level
 * security line, which is left out here: only the table owner may change a
 * table's security, and the app's role may not own a table a deploy created.
 */
export const CHAT_MESSAGES_SQL = `-- Messages the signed-in user sent and the replies Toby gave.
create table if not exists chat_messages (
  id text primary key,
  user_email text not null,
  session_id text,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_user_created_idx
  on chat_messages (user_email, created_at desc);

create index if not exists chat_messages_session_created_idx
  on chat_messages (session_id, created_at);`;
