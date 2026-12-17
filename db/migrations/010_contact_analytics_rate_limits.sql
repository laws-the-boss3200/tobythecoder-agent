-- Contact messages, first-party aggregate page views, and durable API rate
-- limits. Row level security is on and only the server's own role (toby_app)
-- may read or write these rows. The browser reaches them only through server
-- routes that validate the caller and scope queries to that caller.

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

create table if not exists page_views (
  view_day date not null,
  path text not null,
  view_count integer not null default 0 check (view_count >= 0),
  primary key (view_day, path)
);

create index if not exists page_views_day_idx
  on page_views (view_day);

create table if not exists api_rate_limits (
  key text primary key,
  count integer not null default 0 check (count >= 0),
  window_started_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists api_rate_limits_expires_idx
  on api_rate_limits (expires_at);

alter table contact_messages enable row level security;
alter table page_views enable row level security;
alter table api_rate_limits enable row level security;

drop policy if exists contact_messages_app_all on public.contact_messages;
create policy contact_messages_app_all on public.contact_messages
  for all
  to toby_app
  using (true)
  with check (true);
grant select, insert, update, delete on public.contact_messages to toby_app;

drop policy if exists page_views_app_all on public.page_views;
create policy page_views_app_all on public.page_views
  for all
  to toby_app
  using (true)
  with check (true);
grant select, insert, update, delete on public.page_views to toby_app;

drop policy if exists api_rate_limits_app_all on public.api_rate_limits;
create policy api_rate_limits_app_all on public.api_rate_limits
  for all
  to toby_app
  using (true)
  with check (true);
grant select, insert, update, delete on public.api_rate_limits to toby_app;
