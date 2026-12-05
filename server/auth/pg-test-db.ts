/**
 * Test-only: in-process Postgres (PGlite) with every migration applied (the J1/J2 RPCs are
 * migrations 20261205030000/040000), plus an `rpc` shim that behaves like supabase-js (named arguments, rows back,
 * SQLSTATE in `error.code`). Never imported by app code.
 */
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Rpc } from "./pg";

const root = join(__dirname, "..", "..");
/** The drafts are now migrations; kept empty so callers that import it keep working. */
export const RPC_DRAFTS: string[] = ["server/delivery/candidate-rows.draft.sql"];

export async function createTestDb() {
  const db = new PGlite();
  await db.exec(`
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as 'select null::uuid';
    create role authenticated; create role anon; create role service_role;
  `);
  const dir = join(root, "supabase", "migrations");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(join(dir, f), "utf8"));
  for (const f of RPC_DRAFTS) await db.exec(readFileSync(join(root, f), "utf8"));

  const rpc: Rpc = async (fn, args) => {
    const names = Object.keys(args);
    const values = names.map((k) => {
      const v = args[k];
      return v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v;
    });
    try {
      const { rows } = await db.query(`select * from public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(", ")})`, values);
      return { data: rows, error: null };
    } catch (e) {
      const err = e as Error & { code?: string };
      return { data: null, error: { message: err.message, code: err.code } };
    }
  };

  const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
  return { db, rpc, one };
}
export type TestDb = Awaited<ReturnType<typeof createTestDb>>;
