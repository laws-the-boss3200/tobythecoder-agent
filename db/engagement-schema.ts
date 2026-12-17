/**
 * Contact messages, first-party page-view counts and durable API rate limits.
 * The runtime creates these tables on first use; db/migrations/010_contact_analytics_rate_limits.sql
 * holds the same definitions plus the row level security lines and the app role's policies.
 */
export const ENGAGEMENT_SQL = `-- Messages sent through the public contact form.
create table if not exists contact_messages (
  id text primary key,
  name text not null,
  email text not null,
  subject text,
  message text not null,
  user_email text,
  status text not null default 'new' check (status in ('new', 'read')),
  created_at timestamptz not null default now()
);

create index if not exists contact_messages_created_idx
  on contact_messages (created_at desc);

-- Daily page views per public path. No IP address, cookie or user id is stored.
create table if not exists page_views (
  view_day date not null,
  path text not null,
  view_count integer not null default 0 check (view_count >= 0),
  primary key (view_day, path)
);

create index if not exists page_views_day_idx
  on page_views (view_day);

-- Fixed-window counters used by the API and auth rate limits. The key is a
-- one-way hash, never a raw IP address or email address.
create table if not exists api_rate_limits (
  key text primary key,
  count integer not null default 0 check (count >= 0),
  window_started_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists api_rate_limits_expires_idx
  on api_rate_limits (expires_at);`;
