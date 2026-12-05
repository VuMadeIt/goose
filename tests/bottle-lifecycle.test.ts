/** Bottle lifecycle SQL (migration 20261205010000) on in-process Postgres. */
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const dir = join(__dirname, "..", "supabase", "migrations");
let db: PGlite;
let n = 0;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as 'select null::uuid';
    create role authenticated;
    create role anon;
  `);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(join(dir, f), "utf8"));
}, 60_000);

const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const profile = async () => (await one<{ id: string }>(`insert into public.profiles (display_name) values ('P') returning id`)).id;

async function world(expiresIn = "1 day") {
  const [sender, via] = [await profile(), await profile()];
  const key = `k${++n}`;
  const bottle = (await one<{ id: string }>(
    `insert into public.bottles (sender_id, body, audience_spec, released_at, expires_at, status, idempotency_key)
     values ($1, 'hi', '{}', now(), now() + $2::interval, 'active', $3) returning id`, [sender, expiresIn, key],
  )).id;
  const fr = (await one<{ id: string }>(
    `insert into public.forward_requests (bottle_id, intermediary_profile_id, token_hash, expires_at) values ($1, $2, $3, now() + interval '1 hour') returning id`,
    [bottle, via, `fr${n}`],
  )).id;
  const d = (await one<{ id: string }>(`insert into public.deliveries (bottle_id, channel, forward_request_id, status) values ($1, 'forwarded', $2, 'link_issued') returning id`, [bottle, fr])).id;
  await db.query(
    `insert into public.share_links (bottle_id, delivery_id, forward_request_id, created_by_profile_id, token_hash, expires_at) values ($1, $2, $3, $4, $5, now() + interval '1 hour')`,
    [bottle, d, fr, via, `sl${n}`],
  );
  return { sender, via, bottle, fr, d };
}

describe("bottle lifecycle SQL", () => {
  it("bottle_is_live follows status and server time", async () => {
    const w = await world("2 hours");
    expect((await one<{ live: boolean }>(`select public.bottle_is_live($1) as live`, [w.bottle])).live).toBe(true);
    expect((await one<{ live: boolean }>(`select public.bottle_is_live($1, now() + interval '2 hours') as live`, [w.bottle])).live).toBe(false);
  });

  it("expire_due_bottles expires once and revokes open requests, links and unreplied deliveries", async () => {
    const w = await world("2 hours");
    const later = `now() + interval '3 hours'`;
    const first = (await db.query<{ bottle_id: string }>(`select * from public.expire_due_bottles(${later})`)).rows.map((r) => r.bottle_id);
    expect(first).toContain(w.bottle);
    const second = (await db.query<{ bottle_id: string }>(`select * from public.expire_due_bottles(${later})`)).rows.map((r) => r.bottle_id);
    expect(second).not.toContain(w.bottle);
    expect((await one<{ status: string }>(`select status from public.bottles where id = $1`, [w.bottle])).status).toBe("expired");
    expect((await one<{ status: string }>(`select status from public.forward_requests where id = $1`, [w.fr])).status).toBe("expired");
    expect((await one<{ status: string }>(`select status from public.deliveries where id = $1`, [w.d])).status).toBe("expired");
    expect((await one<{ revoked_at: string | null }>(`select revoked_at from public.share_links where delivery_id = $1`, [w.d])).revoked_at).not.toBeNull();
  });

  it("withdraw_bottle is sender-only, single-shot, and revokes access", async () => {
    const w = await world();
    expect((await one<{ ok: boolean }>(`select public.withdraw_bottle($1, $2) as ok`, [w.bottle, w.via])).ok).toBe(false);
    expect((await one<{ ok: boolean }>(`select public.withdraw_bottle($1, $2) as ok`, [w.bottle, w.sender])).ok).toBe(true);
    expect((await one<{ ok: boolean }>(`select public.withdraw_bottle($1, $2) as ok`, [w.bottle, w.sender])).ok).toBe(false);
    expect((await one<{ status: string }>(`select status from public.forward_requests where id = $1`, [w.fr])).status).toBe("revoked");
    expect((await one<{ revoked_at: string | null }>(`select revoked_at from public.share_links where delivery_id = $1`, [w.d])).revoked_at).not.toBeNull();
    expect((await one<{ live: boolean }>(`select public.bottle_is_live($1) as live`, [w.bottle])).live).toBe(false);
  });

  it("links and forward requests are clamped to the bottle expiry", async () => {
    const w = await world("1 hour");
    const row = await one<{ clamped: boolean }>(
      `insert into public.forward_requests (bottle_id, token_hash, expires_at) values ($1, 'late', now() + interval '2 hours')
       returning expires_at = (select expires_at from public.bottles where id = $1) as clamped`, [w.bottle],
    );
    expect(row.clamped).toBe(true);
    const draft = (await one<{ id: string }>(
      `insert into public.bottles (sender_id, body, audience_spec, idempotency_key) values ($1, 'd', '{}', 'draft-k') returning id`, [w.sender],
    )).id;
    await expect(
      db.query(`insert into public.forward_requests (bottle_id, token_hash, expires_at) values ($1, 'unreleased', now())`, [draft]),
    ).rejects.toThrow(/not released/);
  });

  it("anon and authenticated cannot call lifecycle functions", async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select has_function_privilege('authenticated', 'public.withdraw_bottle(uuid, uuid, timestamptz)', 'execute')
           or has_function_privilege('anon', 'public.expire_due_bottles(timestamptz)', 'execute') as ok`,
    );
    expect(rows[0].ok).toBe(false);
  });
});
