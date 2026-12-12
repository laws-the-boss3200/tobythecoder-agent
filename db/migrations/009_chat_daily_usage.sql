-- One row per account per UTC day, counting the chat messages that account
-- really sent. The day is the primary key part, so the count resets at UTC
-- midnight with no job to run: a new day is a new row.
--
-- Row level security is on, and one policy plus one grant let the app role
-- through. The app connects as toby_app, which does not own this table, so
-- without them row level security returns no rows and refuses every insert.
--
-- The table is also created on first use by lib/db.ts from
-- db/chat-daily-schema.ts, which leaves out the security lines below.

create table if not exists chat_daily_usage (
  user_email text not null,
  usage_day date not null,
  message_count integer not null default 0 check (message_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_email, usage_day)
);

create index if not exists chat_daily_usage_day_idx
  on chat_daily_usage (usage_day);

alter table chat_daily_usage enable row level security;

drop policy if exists chat_daily_usage_app_all on public.chat_daily_usage;
create policy chat_daily_usage_app_all on public.chat_daily_usage
  for all
  to toby_app
  using (true)
  with check (true);

grant select, insert, update, delete on public.chat_daily_usage to toby_app;

comment on table chat_daily_usage is 'Chat messages one account sent on one UTC day; the row is the daily cap counter.';
