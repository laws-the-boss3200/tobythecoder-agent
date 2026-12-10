/**
 * One row per file attached to a chat message, owned by the signed-in user.
 * The bytes live here; the row keeps the message it belongs to. The definition
 * lives here so the runtime can create the table on first use;
 * db/migrations/008_chat_attachments.sql holds the same table plus the row level
 * security line and the app role's policy, which are left out here: only the
 * table owner may change a table's security, and the app's role may not own a
 * table a deploy created.
 */
export const CHAT_ATTACHMENTS_SQL = `-- Files the signed-in user attached to a chat message.
create table if not exists chat_attachments (
  id text primary key,
  message_id text,
  user_email text not null,
  filename text not null,
  mime text not null,
  size_bytes integer not null,
  data bytea not null,
  created_at timestamptz not null default now()
);

create index if not exists chat_attachments_user_created_idx
  on chat_attachments (user_email, created_at desc);`;
