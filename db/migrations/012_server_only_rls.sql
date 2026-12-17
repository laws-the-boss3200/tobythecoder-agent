-- Server-only access for the auth, message and attachment tables that were
-- created by a different role on the live database before their security lines
-- were applied. Row level security blocks anon and authenticated; one policy
-- and grant let the app's own toby_app role through. Every query in the app
-- still filters by the signed-in session's own email.

alter table public."user" enable row level security;
alter table public."session" enable row level security;
alter table public."account" enable row level security;
alter table public."verification" enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_attachments enable row level security;

drop policy if exists auth_app_all on public."user";
create policy auth_app_all on public."user"
  for all to toby_app using (true) with check (true);
grant select, insert, update, delete on public."user" to toby_app;

drop policy if exists auth_app_all on public."session";
create policy auth_app_all on public."session"
  for all to toby_app using (true) with check (true);
grant select, insert, update, delete on public."session" to toby_app;

drop policy if exists auth_app_all on public."account";
create policy auth_app_all on public."account"
  for all to toby_app using (true) with check (true);
grant select, insert, update, delete on public."account" to toby_app;

drop policy if exists auth_app_all on public."verification";
create policy auth_app_all on public."verification"
  for all to toby_app using (true) with check (true);
grant select, insert, update, delete on public."verification" to toby_app;

drop policy if exists chat_messages_app_all on public.chat_messages;
create policy chat_messages_app_all on public.chat_messages
  for all to toby_app using (true) with check (true);
grant select, insert, update, delete on public.chat_messages to toby_app;

drop policy if exists chat_attachments_app_all on public.chat_attachments;
create policy chat_attachments_app_all on public.chat_attachments
  for all to toby_app using (true) with check (true);
grant select, insert, update, delete on public.chat_attachments to toby_app;
