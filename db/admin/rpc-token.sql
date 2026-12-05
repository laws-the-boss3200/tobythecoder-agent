-- One-time provisioning for the HTTPS data path. Run this as the project owner
-- (dashboard SQL editor or management API), NOT through pnpm db:migrate: the app
-- role has no CREATE on the database, so it cannot create this schema.
--
-- Why this exists: Supabase signs its Postgres certificates with a private CA,
-- and a Cloudflare Worker always validates TCP TLS against its own trust store,
-- so a Worker cannot reach this database over the wire. Workers call the
-- functions in db/migrations/003_http_rpc.sql through the Data API instead. That
-- API is reachable with the project's public anon key, so those functions refuse
-- to run without the shared token below. Only the token's SHA-256 is stored.
--
-- 1. Run everything in this file.
-- 2. Insert the hash of the token the app sends:
--
--      insert into app_private.config (key, value)
--      values ('rpc_token_sha256', '<hex sha256 of the token, no trailing newline>')
--      on conflict (key) do update set value = excluded.value;
--
--    printf %s "$SUPABASE_RPC_TOKEN" | sha256sum
--
-- 3. Rotate by repeating step 2 with a new hash; the old token stops working
--    immediately. No need to touch the functions.

create schema if not exists app_private;
revoke all on schema app_private from public;

create table if not exists app_private.config (
  key text primary key,
  value text not null
);
revoke all on app_private.config from public;

-- The functions that call this one are owned by the app role, so it is the role
-- that needs to read the config table. Nothing else gets near it.
grant usage on schema app_private to toby_app;
grant select on app_private.config to toby_app;

create or replace function app_private.rpc_authorized(p_token text)
returns boolean
language sql
security definer
set search_path = app_private
as $$
  select exists (
    select 1
      from app_private.config c
     where c.key = 'rpc_token_sha256'
       and c.value = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
  );
$$;

revoke all on function app_private.rpc_authorized(text) from public;
grant execute on function app_private.rpc_authorized(text) to toby_app;
