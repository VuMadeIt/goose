/**
 * Postgres access for J1/J2 repositories, following W2's pattern (server/bottles/pg-repo.ts):
 * every read and write is one call to a server-only SQL function (RPC), so the same SQL runs
 * under Supabase (`client.rpc`) and in in-process Postgres tests (PGlite).
 *
 * The functions are drafted in supabase/migrations/20261205030000_auth_profile_repo_rpc.sql and
 * supabase/migrations/20261205040000_delivery_store_rpc.sql for Wajeeh to turn into migrations.
 * Server-only: build the client with the service-role key, never the anon key.
 */
import { createClient } from "@supabase/supabase-js";
import { fail } from "./errors";

export type RpcError = { message: string; code?: string };
export type RpcResult = { data: unknown; error: RpcError | null };
/** Structurally compatible with `supabaseClient.rpc` and with W2's `Rpc`. */
export type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult>;

const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
/** e.g. a non-UUID id from a URL or a stale dev cookie: nothing can match it. */
const INVALID_TEXT = "22P02";

export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/**
 * Calls `fn` and returns its rows. Unique violations become `conflict`; anything else is a server error.
 * `onError` sees the raw error first and may throw a more specific ServiceError.
 */
export async function rows<T>(rpc: Rpc, fn: string, args: Record<string, unknown>, onError?: (e: RpcError) => void): Promise<T[]> {
  const { data, error } = await rpc(fn, args);
  if (error) {
    onError?.(error);
    if (error.code === UNIQUE_VIOLATION) return fail("conflict", "that already exists");
    if (error.code === FOREIGN_KEY_VIOLATION) return fail("invalid", "refers to something that doesn't exist");
    if (error.code === INVALID_TEXT) return fail("not_found", "not found");
    throw new Error(`${fn}: ${error.message}`);
  }
  if (data === null || data === undefined) return [];
  return (Array.isArray(data) ? data : [data]) as T[];
}

export async function first<T>(rpc: Rpc, fn: string, args: Record<string, unknown>, onError?: (e: RpcError) => void): Promise<T | null> {
  return (await rows<T>(rpc, fn, args, onError))[0] ?? null;
}

/** Scalar-returning functions (boolean, text). PostgREST returns the bare value; PGlite shims return a row. */
export async function scalar<T>(rpc: Rpc, fn: string, args: Record<string, unknown>): Promise<T> {
  const [v] = await rows<unknown>(rpc, fn, args);
  if (v !== null && typeof v === "object" && fn in (v as Record<string, unknown>)) return (v as Record<string, T>)[fn];
  return v as T;
}

export const iso = (v: string | Date | null | undefined): string | null => (v === null || v === undefined ? null : new Date(v).toISOString());
export const isoReq = (v: string | Date): string => new Date(v).toISOString();

/** Maps camelCase patch keys to snake_case columns, keeping only the allowed ones. */
export function patchOf(patch: Record<string, unknown>, columns: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    const col = columns[k];
    if (!col) throw new Error(`patch key "${k}" is not updatable here`);
    out[col] = v;
  }
  return out;
}

export function serviceRoleConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return !!(env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

/** The service-role RPC caller, or null when Supabase isn't configured. Server-only. */
export function createServiceRpc(env: Record<string, string | undefined> = process.env): Rpc | null {
  if (!serviceRoleConfigured(env)) return null;
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return (fn, args) => client.rpc(fn, args);
}
