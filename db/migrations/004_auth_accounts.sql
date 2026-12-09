-- Accounts and sessions for email + password and Google sign-in.
--
-- These are Better Auth's own core tables, written out in the identifiers the
-- library sends: table names are lowercase and column names keep the camelCase
-- of Better Auth's schema (getAuthTables in better-auth 1.7.17). Renaming a
-- column here breaks sign-in, so change it only together with the library's
-- schema.
--
-- Row level security is on and no policy is granted, matching the other tables:
-- only the server's own connection (the table owner) reads or writes accounts.

create table if not exists "user" (
  "id" text primary key,
  "name" text not null,
  "email" text not null unique,
  "emailVerified" boolean not null default false,
  "image" text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table if not exists "session" (
  "id" text primary key,
  "expiresAt" timestamptz not null,
  "token" text not null unique,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now(),
  "ipAddress" text,
  "userAgent" text,
  "userId" text not null references "user" ("id") on delete cascade
);

create index if not exists session_user_id_idx on "session" ("userId");

-- One row per way a person can sign in: providerId 'credential' holds the
-- password hash, 'google' holds the linked Google account.
create table if not exists "account" (
  "id" text primary key,
  "accountId" text not null,
  "providerId" text not null,
  "userId" text not null references "user" ("id") on delete cascade,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope" text,
  "password" text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create index if not exists account_user_id_idx on "account" ("userId");

create table if not exists "verification" (
  "id" text primary key,
  "identifier" text not null,
  "value" text not null,
  "expiresAt" timestamptz not null,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create index if not exists verification_identifier_idx on "verification" ("identifier");

alter table "user" enable row level security;
alter table "session" enable row level security;
alter table "account" enable row level security;
alter table "verification" enable row level security;

comment on table "account" is 'providerId credential holds the password hash; providerId google holds the linked Google account.';
