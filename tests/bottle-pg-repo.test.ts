/**
 * RealBottleService on the Postgres repo (migration 20261205020000) in in-process Postgres.
 * The `rpc` shim mirrors supabase-js: named arguments, rows back as JSON.
 */
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Candidate, Delivery, DiscoveryResult } from "@/shared/contracts";
import { InMemoryEventBus } from "@/shared/fixtures";
import { PgBottleRepo, type Rpc } from "@/server/bottles/pg-repo";
import { RealBottleService } from "@/server/bottles/service";

const dir = join(__dirname, "..", "supabase", "migrations");
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as 'select null::uuid';
    create role authenticated; create role anon; create role service_role;
  `);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(join(dir, f), "utf8"));
}, 60_000);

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
    return { data: null, error: { message: (e as Error).message } };
  }
};

const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];

async function setup(opts: { failDeliveries?: number } = {}) {
  const sender = (await one<{ id: string }>(`insert into public.profiles (display_name) values ('S') returning id`)).id;
  const target = (await one<{ id: string }>(`insert into public.profiles (display_name) values ('T') returning id`)).id;
  const via = (await one<{ id: string }>(`insert into public.profiles (display_name) values ('V') returning id`)).id;
  const runId = (await one<{ id: string }>(
    `insert into public.discovery_runs (sender_id, goal, audience_spec, deadline_at, status) values ($1, 'g', '{}', now(), 'completed') returning id`, [sender],
  )).id;
  const cand: Candidate = {
    candidateRowId: crypto.randomUUID(), ref: { kind: "profile", profileId: target }, displayLabel: "Someone", explanation: "x",
    paths: [{ intermediary: { kind: "profile", profileId: via }, edgeKind: "friendship", verified: true }],
    evidence: [{ sourceType: "profile_interests", sourceRef: "p", excerptOrSummary: "e", observedAt: new Date().toISOString() }],
    relevance: 1, routeStrength: 1, confidence: 1, isStrong: true, missingSignals: [], deliveryChannel: "in_app",
  };
  const result: DiscoveryResult = { runId, status: "completed", source: "local", candidates: [cand], strongMatchCount: 1, fallbackUsed: false, limitations: [], usage: { providerRequests: 0, modelCalls: 0, workers: 0, elapsedMs: 1 } };
  let failures = opts.failDeliveries ?? 0;
  const calls: string[] = [];
  const bus = new InMemoryEventBus();
  const service = new RealBottleService({
    repo: new PgBottleRepo(rpc),
    discovery: { getResults: async () => result },
    delivery: {
      createDeliveries: async (bottleId: string, cs: Candidate[]) => {
        if (failures-- > 0) throw new Error("down");
        calls.push(bottleId);
        return cs.map(() => ({}) as Delivery);
      },
    },
    events: bus,
  });
  const actor = { kind: "profile" as const, profileId: sender };
  const input = (key: string, hours = 24) => ({
    draft: { body: "hello pond", audienceDescription: "pond people", discoveryRunId: runId },
    selectedCandidateRowIds: [cand.candidateRowId], expiresAt: new Date(Date.now() + hours * 3600_000).toISOString(), idempotencyKey: key,
  });
  return { service, bus, calls, actor, input, sender };
}

describe("PgBottleRepo + RealBottleService", () => {
  it("releases, round-trips the record, and is idempotent", async () => {
    const s = await setup();
    const a = await s.service.release(s.actor, s.input("pg-key-0001"));
    const b = await s.service.release(s.actor, s.input("pg-key-0001"));
    expect(b.bottleId).toBe(a.bottleId);
    expect(s.calls).toEqual([a.bottleId]);
    const got = await s.service.get(s.actor, a.bottleId);
    expect(got).toMatchObject({ status: "active", body: "hello pond", audienceDescription: "pond people", senderId: s.sender });
    const row = await one<{ deliveries_created_at: string | null; delivery_count: number }>(`select deliveries_created_at, delivery_count from public.bottles where id = $1`, [a.bottleId]);
    expect(row.deliveries_created_at).not.toBeNull();
    expect(row.delivery_count).toBe(1);
  });

  it("retries the delivery step from the stored selection", async () => {
    const s = await setup({ failDeliveries: 1 });
    await expect(s.service.release(s.actor, s.input("pg-key-0002"))).rejects.toMatchObject({ code: "unavailable" });
    const again = await s.service.release(s.actor, s.input("pg-key-0002"));
    expect(s.calls).toEqual([again.bottleId]);
    expect(await s.service.listMine(s.actor)).toHaveLength(1);
  });

  it("withdraw revokes in SQL and emits once", async () => {
    const s = await setup();
    const { bottleId } = await s.service.release(s.actor, s.input("pg-key-0003"));
    const via = (await one<{ id: string }>(`insert into public.profiles (display_name) values ('I') returning id`)).id;
    const fr = (await one<{ id: string }>(`insert into public.forward_requests (bottle_id, intermediary_profile_id, token_hash, expires_at) values ($1, $2, 'pg-fr-3', now() + interval '1 hour') returning id`, [bottleId, via])).id;
    await s.service.withdraw(s.actor, bottleId);
    await s.service.withdraw(s.actor, bottleId);
    expect(s.bus.all().filter((e) => e.type === "bottle.withdrawn")).toHaveLength(1);
    expect((await one<{ status: string }>(`select status from public.forward_requests where id = $1`, [fr])).status).toBe("revoked");
    expect(await s.service.checkLive(bottleId)).toEqual({ live: false, reason: "withdrawn" });
  });

  it("expiry sweep flips due bottles once", async () => {
    const s = await setup();
    const { bottleId } = await s.service.release(s.actor, s.input("pg-key-0004", 1));
    await db.query(`update public.bottles set expires_at = now() - interval '1 minute', released_at = now() - interval '2 hours', created_at = now() - interval '2 hours' where id = $1`, [bottleId]);
    expect(await s.service.expireDue()).toBeGreaterThanOrEqual(1);
    expect((await s.service.get(s.actor, bottleId)).status).toBe("expired");
    expect(s.bus.all().filter((e) => e.type === "bottle.expired")).toHaveLength(1);
  });

  it("refuses unsupported transitions", async () => {
    const r = await rpc("goose_bottle_transition", { p_id: crypto.randomUUID(), p_from: "expired", p_to: "active", p_now: new Date().toISOString() });
    expect(r.error?.message).toMatch(/unsupported/);
  });

  it("only service_role may execute the RPCs", async () => {
    const { rows } = await db.query<{ svc: boolean; auth: boolean }>(
      `select has_function_privilege('service_role', 'public.goose_bottle_get(uuid)', 'execute') as svc,
              has_function_privilege('authenticated', 'public.goose_bottle_get(uuid)', 'execute') as auth`,
    );
    expect(rows[0]).toEqual({ svc: true, auth: false });
  });
});
