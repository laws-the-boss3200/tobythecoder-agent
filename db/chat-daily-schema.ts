/**
 * One row per account per UTC day: how many chat messages that account sent.
 * The definition lives here so the runtime can create the table on first use;
 * db/migrations/009_chat_daily_usage.sql holds the same table plus the row
 * level security lines, which are left out here: only the table owner may
 * change a table's security, and the app's role may not own a deploy's table.
 */
export const CHAT_DAILY_USAGE_SQL = `-- Messages one account sent on one UTC day.
create table if not exists chat_daily_usage (
  user_email text not null,
  usage_day date not null,
  message_count integer not null default 0 check (message_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_email, usage_day)
);

create index if not exists chat_daily_usage_day_idx
  on chat_daily_usage (usage_day);`;
