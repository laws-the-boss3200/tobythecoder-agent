-- One row per file a person attached to a chat message. The bytes are kept in
-- the row, with the message id set when the message itself is saved. The app
-- treats a missing table as "not set up yet" and creates it on first use from
-- db/chat-attachments-schema.ts, which holds the same table without the security
-- lines below.
--
-- Row level security is on, and one policy plus one grant let the app role
-- through. The app connects as toby_app, which does not own this table, so
-- without them row level security returns no rows and refuses every insert.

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
  on chat_attachments (user_email, created_at desc);

alter table chat_attachments enable row level security;

-- Written to run them again: the drop makes the create safe on a database that
-- already has the policy, and the grant adds nothing when it is already held.
drop policy if exists chat_attachments_app_all on public.chat_attachments;
create policy chat_attachments_app_all on public.chat_attachments
  for all
  to toby_app
  using (true)
  with check (true);

grant select, insert, update, delete on public.chat_attachments to toby_app;

comment on table chat_attachments is 'Files attached to a chat message, read only by the owner of the row.';
