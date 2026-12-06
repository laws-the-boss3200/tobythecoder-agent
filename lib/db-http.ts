/**
 * Database access over the Supabase Data API.
 *
 * Supabase signs its Postgres and pooler certificates with a private CA
 * ("Supabase Root 2021 CA"). A Cloudflare Worker always validates TCP TLS
 * against the runtime trust store and cannot be handed a CA or told to skip
 * verification, so a Worker can never open a trusted Postgres connection to
 * this database: the handshake completes, the server gets nothing it can use,
 * and the connection drops. The same database is therefore reached over HTTPS —
 * PostgREST, with a public certificate chain — on Workers only. Node runtimes
 * keep the direct `pg` connection in lib/db.ts.
 *
 * The Data API is reachable with the project's public anon key, so the SQL
 * functions in db/migrations/003_http_rpc.sql refuse to run without the shared
 * token sent here. Only a SHA-256 of that token is stored in the database.
 */
import type { ChatSessionRecord, NewReceipt, Receipt } from "./db";

type RpcConfig = {
  readonly key: string;
  readonly token: string;
  readonly url: string;
};

/**
 * `DB_TRANSPORT=http|pg` from the environment, or null when unset or not one of
 * those: an unrecognised value never picks a transport, it only falls back.
 */
function transportSetting(): "http" | "pg" | null {
  const setting = process.env.DB_TRANSPORT?.trim().toLowerCase();
  return setting === "http" || setting === "pg" ? setting : null;
}

/** Cloudflare's runtime reports itself this way, on the edge and in workerd. */
export function isWorkersRuntime(): boolean {
  return (
    typeof navigator === "object" &&
    navigator !== null &&
    navigator.userAgent === "Cloudflare-Workers"
  );
}

function configuration(): RpcConfig | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_ANON_KEY?.trim();
  const token = process.env.SUPABASE_RPC_TOKEN?.trim();
  if (!url || !key || !token) return null;
  return { key, token, url };
}

/**
 * Configured, and told to use the Data API. DB_TRANSPORT=http asks for it on any
 * runtime; unset keeps the default, a Worker somewhere that cannot open a TLS
 * Postgres socket.
 */
export function prefersHttpDatabase(): boolean {
  const transport = transportSetting() ?? (isWorkersRuntime() ? "http" : "pg");
  return transport === "http" && configuration() !== null;
}

function failure(message: string, code?: string): Error {
  const error = new Error(message) as Error & { code?: string };
  error.code = code;
  return error;
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const config = configuration();
  if (!config) throw failure("SUPABASE_URL, SUPABASE_ANON_KEY or SUPABASE_RPC_TOKEN is not configured");

  const response = await fetch(`${config.url}/rest/v1/rpc/${name}`, {
    body: JSON.stringify({ p_token: config.token, ...args }),
    headers: {
      // The anon key identifies the project; the token inside the body is what
      // authorises the call.
      Authorization: `Bearer ${config.key}`,
      "Content-Type": "application/json",
      apikey: config.key,
    },
    method: "POST",
  });

  const text = await response.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }

  if (!response.ok) {
    const detail = body as { code?: string; message?: string } | null;
    throw failure(
      detail?.message ?? `Data API request failed with ${response.status}`,
      detail?.code ?? String(response.status),
    );
  }

  return body as T;
}

export async function checkDatabase(): Promise<{
  readonly database: "connected" | "unreachable";
  readonly detail?: string;
  readonly error?: string;
  readonly schema: "missing" | "ready";
}> {
  try {
    const { ready } = await rpc<{ ready: boolean }>("app_health", {});
    return ready
      ? { database: "connected", schema: "ready" }
      : { database: "connected", schema: "missing" };
  } catch (cause) {
    const error = cause as { code?: string; message?: string } | undefined;
    // The message can name the host but never a credential: strip URLs anyway.
    const detail = (error?.message ?? "")
      .split("\n")[0]
      .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-url]")
      .slice(0, 160);
    return {
      database: "unreachable",
      detail: detail || undefined,
      error: error?.code ?? "unknown_error",
      schema: "missing",
    };
  }
}

export async function ensureSchema(): Promise<void> {
  const { ready } = await rpc<{ ready: boolean }>("app_health", {});
  if (!ready) throw failure("The task schema is missing from this database", "MISSING_SCHEMA");
}

export async function createReceipt(
  input: NewReceipt,
): Promise<{ readonly shareToken: string; readonly taskId: string }> {
  return rpc<{ shareToken: string; taskId: string }>("app_create_receipt", {
    p_payload: {
      durationSeconds: input.durationSeconds ?? null,
      events: input.events.map((event) => ({ message: event.message, type: event.type })),
      failed: input.failed,
      mode: input.mode,
      passed: input.passed,
      prUrl: input.prUrl ?? null,
      previewUrl: input.previewUrl ?? null,
      prompt: input.prompt,
      summary: input.summary,
      userEmail: input.userEmail,
      verified: input.verified,
    },
  });
}

export async function getReceiptByToken(token: string): Promise<Receipt | null> {
  const receipt = await rpc<Receipt | null>("app_get_receipt", { p_share_token: token });
  return receipt ?? null;
}

export async function saveChatSession(input: {
  readonly id: string;
  readonly title: string;
  readonly userEmail: string | null;
}): Promise<boolean> {
  return rpc<boolean>("app_save_chat_session", {
    p_id: input.id,
    p_title: input.title,
    p_user_email: input.userEmail,
  });
}

export async function listChatSessions(
  userEmail: string | null,
  limit = 20,
): Promise<ChatSessionRecord[]> {
  const sessions = await rpc<ChatSessionRecord[]>("app_list_chat_sessions", {
    p_limit: limit,
    p_user_email: userEmail,
  });
  return sessions ?? [];
}
