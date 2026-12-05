-- Data API functions for runtimes that cannot open a TLS socket to the database.
--
-- Supabase signs its Postgres and pooler certificates with a private CA
-- ("Supabase Root 2021 CA"). A Cloudflare Worker validates TCP TLS against the
-- runtime trust store and cannot be given a CA, so a Worker can never complete a
-- trusted Postgres connection to this database. Workers call these functions
-- through PostgREST over HTTPS instead, which has a public certificate chain.
--
-- The Data API answers the project's public anon key, so every function here
-- refuses to run without the shared token the app holds. Only the token's
-- SHA-256 is stored, in app_private.config, which PostgREST does not expose; a
-- caller with the public key and no token gets SQLSTATE 42501 back.
--
-- The token table and app_private.rpc_authorized() are provisioned by the
-- project owner with db/admin/rpc-token.sql. This migration runs as the app
-- role so the functions are owned by the same role that owns the tables they
-- touch; a SECURITY DEFINER function owned by anyone else would be denied.

-- Is the schema the app expects present? Replaces the app's own readiness probe.
create or replace function public.app_health(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not app_private.rpc_authorized(p_token) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'ready',
    to_regclass('public.tasks') is not null
      and to_regclass('public.task_events') is not null
      and to_regclass('public.test_runs') is not null
      and to_regclass('public.receipts') is not null
      and to_regclass('public.chat_sessions') is not null
  );
end;
$$;

-- One finished task, its ordered events, its test run and its receipt, in the
-- one transaction a function body gives us.
create or replace function public.app_create_receipt(p_token text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task_id text := 'task_' || replace(gen_random_uuid()::text, '-', '');
  v_run_id text := 'run_' || replace(gen_random_uuid()::text, '-', '');
  v_share_token text;
  v_verified boolean := coalesce((p_payload ->> 'verified')::boolean, false);
  v_passed integer := coalesce((p_payload ->> 'passed')::integer, 0);
  v_failed integer := coalesce((p_payload ->> 'failed')::integer, 0);
begin
  if not app_private.rpc_authorized(p_token) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  -- A receipt may never claim more than the run proved.
  if v_verified and (v_failed > 0 or v_passed = 0) then
    raise exception 'A verified receipt needs passing tests and no failures'
      using errcode = '22023';
  end if;

  -- 128 random bits from the core generator: the app role has no privileges on
  -- the extensions schema, and a share token only has to be unguessable.
  v_share_token := replace(gen_random_uuid()::text, '-', '');

  insert into tasks (id, user_email, mode, prompt, status, summary, preview_url, pr_url,
                     finished_at, started_at, updated_at)
  values (
    v_task_id,
    p_payload ->> 'userEmail',
    (p_payload ->> 'mode')::text,
    p_payload ->> 'prompt',
    case when v_verified then 'verified' else 'needs_attention' end,
    p_payload ->> 'summary',
    nullif(p_payload ->> 'previewUrl', ''),
    nullif(p_payload ->> 'prUrl', ''),
    now(),
    now() - (coalesce((p_payload ->> 'durationSeconds')::integer, 0) * interval '1 second'),
    now()
  );

  insert into task_events (task_id, sequence, type, message)
  select v_task_id, ordinality::integer, event ->> 'type', event ->> 'message'
    from jsonb_array_elements(coalesce(p_payload -> 'events', '[]'::jsonb))
         with ordinality as events(event, ordinality);

  insert into test_runs (id, task_id, loop, passed, failed)
  values (v_run_id, v_task_id, 1, v_passed, v_failed);

  insert into receipts (task_id, share_token, verified, summary, duration_seconds)
  values (
    v_task_id,
    v_share_token,
    v_verified,
    p_payload ->> 'summary',
    nullif(p_payload ->> 'durationSeconds', '')::integer
  );

  return jsonb_build_object('shareToken', v_share_token, 'taskId', v_task_id);
end;
$$;

-- Everything a shared receipt page shows, and nothing else about the task.
create or replace function public.app_get_receipt(p_token text, p_share_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_receipt jsonb;
begin
  if not app_private.rpc_authorized(p_token) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  select jsonb_build_object(
           'durationSeconds', r.duration_seconds,
           'failed', coalesce(sum(tr.failed), 0)::integer,
           'finishedAt', to_jsonb(t.finished_at),
           'mode', t.mode,
           'passed', coalesce(sum(tr.passed), 0)::integer,
           'prUrl', t.pr_url,
           'previewUrl', t.preview_url,
           'prompt', t.prompt,
           'retryCount', t.retry_count,
           'shareToken', r.share_token,
           'summary', r.summary,
           'taskId', t.id,
           'verified', r.verified
         )
    into v_receipt
    from receipts r
    join tasks t on t.id = r.task_id
    left join test_runs tr on tr.task_id = t.id
   where r.share_token = p_share_token
   group by t.id, r.share_token, r.verified, r.summary, r.duration_seconds;

  if v_receipt is null then
    return null;
  end if;

  select v_receipt || jsonb_build_object(
           'events', coalesce(
             jsonb_agg(
               jsonb_build_object('message', e.message, 'sequence', e.sequence, 'type', e.type)
               order by e.sequence asc
             ),
             '[]'::jsonb
           )
         )
    into v_receipt
    from task_events e
   where e.task_id = v_receipt ->> 'taskId';

  return v_receipt;
end;
$$;

create or replace function public.app_save_chat_session(
  p_token text,
  p_id text,
  p_title text,
  p_user_email text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted integer;
begin
  if not app_private.rpc_authorized(p_token) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  insert into chat_sessions (id, title, user_email)
  values (p_id, p_title, p_user_email)
  on conflict (id) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted > 0;
end;
$$;

create or replace function public.app_list_chat_sessions(
  p_token text,
  p_user_email text,
  p_limit integer default 20
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sessions jsonb;
begin
  if not app_private.rpc_authorized(p_token) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object('createdAt', s.created_at, 'id', s.id, 'title', s.title)
             order by s.created_at desc
           ),
           '[]'::jsonb
         )
    into v_sessions
    from (
      select id, title, created_at
        from chat_sessions
       where (p_user_email is null and user_email is null)
          or user_email = p_user_email
       order by created_at desc
       limit greatest(1, least(coalesce(p_limit, 20), 100))
    ) s;

  return v_sessions;
end;
$$;

revoke all on function public.app_health(text) from public;
revoke all on function public.app_create_receipt(text, jsonb) from public;
revoke all on function public.app_get_receipt(text, text) from public;
revoke all on function public.app_save_chat_session(text, text, text, text) from public;
revoke all on function public.app_list_chat_sessions(text, text, integer) from public;

grant execute on function public.app_health(text) to anon, authenticated;
grant execute on function public.app_create_receipt(text, jsonb) to anon, authenticated;
grant execute on function public.app_get_receipt(text, text) to anon, authenticated;
grant execute on function public.app_save_chat_session(text, text, text, text) to anon, authenticated;
grant execute on function public.app_list_chat_sessions(text, text, integer) to anon, authenticated;
