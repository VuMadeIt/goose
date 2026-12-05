/** Applies every migration to an in-process Postgres (PGlite) with a stub Supabase auth schema. */
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const dir = join(__dirname, "..", "supabase", "migrations");
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as 'select null::uuid';
    create role authenticated;
    create role anon;
  `);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, f), "utf8"));
  }
}, 60_000);

const profile = async (name: string) =>
  (await db.query<{ id: string }>(`insert into public.profiles (display_name) values ($1) returning id`, [name])).rows[0].id;

describe("migrations", () => {
  it("create every spec table with RLS enabled", async () => {
    const { rows } = await db.query<{ tablename: string; rowsecurity: boolean }>(
      `select tablename, rowsecurity from pg_tables where schemaname = 'public' order by tablename`,
    );
    expect(rows.map((r) => r.tablename)).toEqual([
      "blocks", "bottles", "candidate_evidence", "candidate_paths", "connection_invites", "conversation_reads", "conversations",
      "deliveries", "discovery_candidates", "discovery_runs", "external_profiles", "forward_requests",
      "friendships", "goose_identities", "guest_sessions", "journey_events", "messages", "profiles",
      "provider_cache", "provider_requests", "reports", "research_events", "share_links", "social_edges",
    ]);
    expect(rows.every((r) => r.rowsecurity)).toBe(true);
  });

  it("friendships must be a canonical pair", async () => {
    const [a, b] = [await profile("A"), await profile("B")].sort();
    await expect(db.query(`insert into public.friendships (user_a, user_b, requested_by) values ($1, $2, $1)`, [b, a])).rejects.toThrow();
    await db.query(`insert into public.friendships (user_a, user_b, requested_by) values ($1, $2, $1)`, [a, b]);
  });

  it("discovery runs explore at most three intermediaries", async () => {
    const s = await profile("Sender");
    await expect(
      db.query(`insert into public.discovery_runs (sender_id, goal, audience_spec, explored_intermediaries, deadline_at) values ($1, 'g', '{}', array['a','b','c','d'], now())`, [s]),
    ).rejects.toThrow();
  });

  it("invite links cannot exceed their use limit", async () => {
    const s = await profile("S2");
    const i = await profile("I2");
    const bottle = (await db.query<{ id: string }>(
      `insert into public.bottles (sender_id, body, audience_spec, released_at, expires_at, status, idempotency_key) values ($1, 'hi', '{}', now(), now() + interval '1 day', 'active', 'k1') returning id`, [s],
    )).rows[0].id;
    const fr = (await db.query<{ id: string }>(`insert into public.forward_requests (bottle_id, intermediary_profile_id, token_hash, expires_at) values ($1, $2, 'h1', now() + interval '1 day') returning id`, [bottle, i])).rows[0].id;
    const d = (await db.query<{ id: string }>(`insert into public.deliveries (bottle_id, channel, forward_request_id, status) values ($1, 'forwarded', $2, 'link_issued') returning id`, [bottle, fr])).rows[0].id;
    await expect(
      db.query(`insert into public.share_links (bottle_id, delivery_id, forward_request_id, created_by_profile_id, token_hash, use_count, expires_at) values ($1, $2, $3, $4, 't1', 2, now() + interval '1 day')`, [bottle, d, fr, i]),
    ).rejects.toThrow();
  });
});
