/**
 * Builds the Postgres BottleRepo from the service-role Supabase client. Server-only.
 * Returns null when Supabase isn't configured, so callers can fall back to 503 honestly.
 */
import { createClient } from "@supabase/supabase-js";
import { PgBottleRepo, type Rpc } from "./pg-repo";

export function createSupabaseBottleRepo(env: Record<string, string | undefined> = process.env): PgBottleRepo | null {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const rpc: Rpc = (fn, args) => client.rpc(fn, args);
  return new PgBottleRepo(rpc);
}
