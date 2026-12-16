-- Messages the signed-in user sent and the replies Toby gave, so a conversation
-- is still there after a reload. One row belongs to one user by email.
--
-- Row level security is on and no policy is granted, matching the other tables:
-- only the server's own connection (the table owner) reads or writes these rows.
--
-- The table and indexes are also applied on first use by lib/db.ts, from
-- db/chat-messages-schema.ts. That runtime copy leaves out the security line:
-- only the owner may set it, and the app role may not own a table a deploy made.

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
  on chat_messages (session_id, created_at);

alter table chat_messages enable row level security;
