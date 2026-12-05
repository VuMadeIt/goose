/**
 * Discovery against local Supabase: the fixture graph is seeded as `is_fixture` rows, searched
 * through `supabaseDiscoveryGraph`, and the run is read back from the Goose tables by a fresh
 * service (as another server instance would). Only rows created here are removed afterwards.
 *   pnpm db:start && pnpm test:integration
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/shared/contracts";
import { FIXTURE_BLOCKS, FIXTURE_EXTERNAL_PROFILES, FIXTURE_FRIENDSHIPS, FIXTURE_IDENTITIES, FIXTURE_PROFILES, FIXTURE_SOCIAL_EDGES, SCENARIOS } from "@/shared/fixtures";
import { MemoryEventLog } from "@/server/discovery/local/events";
import { SupabaseRunStore } from "@/server/discovery/local/run-store";
import { GooseDiscoveryService } from "@/server/discovery/local/service";
import { supabaseDiscoveryGraph } from "@/server/discovery/local/supabase-graph";
import { ProviderCache } from "@/server/providers/cache";
import { SupabaseCacheStore } from "@/server/providers/supabase-cache";
import { SupabaseImportStore } from "@/server/providers/import";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const local = /^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url) && !!key;

const tag = Math.random().toString(36).slice(2, 8);
const ext = (id: string) => `${id}_${tag}`;
let db: SupabaseClient;
const idOf = new Map<string, string>();
const extRowIds: string[] = [];

async function insert(table: string, rows: object[]) {
  const r = await db.from(table).insert(rows);
  if (r.error) throw r.error;
}

async function seed() {
  const { data, error } = await db
    .from("profiles")
    .insert(FIXTURE_PROFILES.map((p) => ({ display_name: p.displayName, bio: p.bio, interests: p.interests, goals: p.goals, discoverable: p.discoverable, delivery_opt_in: p.deliveryOptIn, is_fixture: true })))
    .select("id");
  if (error) throw error;
  FIXTURE_PROFILES.forEach((p, i) => idOf.set(p.id, data![i].id));
  const friendships = FIXTURE_FRIENDSHIPS.map((f) => {
    const [a, b] = [idOf.get(f.userA)!, idOf.get(f.userB)!].sort();
    return { user_a: a, user_b: b, status: "accepted", requested_by: a, accepted_at: new Date().toISOString() };
  });
  const blocks = FIXTURE_BLOCKS.map((b) => ({ blocker_id: idOf.get(b.blockerId)!, blocked_id: idOf.get(b.blockedId)! }));
  await insert("friendships", friendships);
  await insert("blocks", blocks);
  const xp = await db
    .from("external_profiles")
    .insert(FIXTURE_EXTERNAL_PROFILES.map((x) => ({ platform: x.platform, external_id: ext(x.externalId), username: x.username, public_bio: x.publicBio, interest_tags: x.interestTags })))
    .select("id,external_id");
  if (xp.error) throw xp.error;
  extRowIds.push(...xp.data.map((r) => r.id));
  const xpId = new Map(xp.data.map((r) => [r.external_id, r.id]));
  const ids = Object.entries(FIXTURE_IDENTITIES).map(([p, x]) => ({ profile_id: idOf.get(p)!, external_profile_id: xpId.get(ext(x))! }));
  const edges = FIXTURE_SOCIAL_EDGES.map((e) => ({ source_external_id: ext(e.sourceExternalId), target_external_id: ext(e.targetExternalId), relationship_type: e.relationshipType, provenance: e.provenance }));
  await insert("goose_identities", ids);
  await insert("social_edges", edges);
}

describe.skipIf(!local)("discovery on local Supabase", () => {
  beforeAll(async () => {
    db = createClient(url, key, { auth: { persistSession: false } });
    await seed();
  }, 30_000);

  afterAll(async () => {
    if (!db) return;
    const edgeIds = FIXTURE_SOCIAL_EDGES.map((e) => ext(e.sourceExternalId));
    await db.from("social_edges").delete().in("source_external_id", [...edgeIds, ext("ig_friend_a")]);
    await db.from("external_profiles").delete().in("external_id", [ext("ig_friend_a"), ext("ig_imported")]);
    await db.from("provider_cache").delete().eq("account_id", ext("cache_probe"));
    // Profiles cascade to friendships, blocks, identities and discovery runs.
    await db.from("profiles").delete().eq("is_fixture", true).in("id", [...idOf.values()]);
    await db.from("external_profiles").delete().in("id", extRowIds);
  });

  const service = () => new GooseDiscoveryService({ graph: supabaseDiscoveryGraph(db, { includeFixtures: true }), store: new SupabaseRunStore(db), events: new MemoryEventLog() });

  it("searches the seeded graph and persists a run another instance can read and replay", async () => {
    const sender: Actor = { kind: "profile", profileId: idOf.get("demo_sender")! };
    const svc = service();
    const { runId } = await svc.search(sender, SCENARIOS.sufficient.input);
    const live = (await svc.wait(runId))!;

    expect(live.source).toBe("local");
    expect(live.strongMatchCount).toBeGreaterThanOrEqual(3);
    expect(live.usage).toMatchObject({ providerRequests: 0, workers: 0 });
    const found = live.candidates.map((c) => (c.ref.kind === "profile" ? c.ref.profileId : c.ref.externalId));
    expect(found).toEqual(expect.arrayContaining([idOf.get("demo_target_1"), idOf.get("demo_target_2"), idOf.get("demo_target_3"), ext("ig_ext_target_4")]));
    for (const banned of ["demo_sender", "demo_friend_a", "demo_friend_b", "demo_blocked", "demo_third_hop"]) expect(found).not.toContain(idOf.get(banned));

    const other = service();
    const stored = (await other.find(sender, runId))!;
    expect(stored.result.candidates.map((c) => c.candidateRowId).sort()).toEqual(live.candidates.map((c) => c.candidateRowId).sort());
    expect(stored.result).toMatchObject({ status: live.status, source: "local", strongMatchCount: live.strongMatchCount });
    const extCandidate = stored.result.candidates.find((c) => c.ref.kind === "external")!;
    expect(extCandidate.paths).toEqual([{ intermediary: { kind: "profile", profileId: idOf.get("demo_friend_b") }, edgeKind: "observed_mutual", verified: false }]);
    expect(stored.routeLabels[`p:${idOf.get("demo_friend_b")}`]).toBe("Demo Friend B");

    const events = await other.storedEvents(sender, runId, 0);
    expect(events.map((e) => e.type)).toEqual(["discovery.started", "discovery.local.completed", "discovery.completed"]);
    expect((await other.storedEvents(sender, runId, events[0].seq)).length).toBe(2);

    const stranger: Actor = { kind: "profile", profileId: idOf.get("demo_target_1")! };
    expect(await other.find(stranger, runId)).toBeNull();
    expect(await other.storedEvents(stranger, runId, 0)).toEqual([]);
  });

  it("an imported mutual becomes an observed route through that friend", async () => {
    await new SupabaseImportStore(db).save(idOf.get("demo_friend_a")!, {
      self: { externalId: ext("ig_friend_a"), username: "friend.a" },
      firstDegree: [{ externalId: ext("ig_imported"), username: "imported.maker", bio: "Making indie games and odd game design experiments." }],
      provenance: "hikerapi",
      complete: true,
      requests: 3,
      limitations: [],
    });
    const sender: Actor = { kind: "profile", profileId: idOf.get("demo_sender")! };
    const svc = service();
    const { runId } = await svc.search(sender, SCENARIOS.sufficient.input);
    const r = (await svc.wait(runId))!;
    const imported = r.candidates.find((c) => c.ref.kind === "external" && c.ref.externalId === ext("ig_imported"));
    expect(imported?.paths).toEqual([{ intermediary: { kind: "profile", profileId: idOf.get("demo_friend_a") }, edgeKind: "observed_mutual", verified: false }]);
    expect(imported?.deliveryChannel).toBe("forwarded");
  });

  it("records the provider ledger without cache hits", async () => {
    const loner: Actor = { kind: "profile", profileId: idOf.get("demo_loner")! };
    const svc = service();
    const { runId } = await svc.search(loner, SCENARIOS.empty.input);
    await svc.wait(runId);
    const t = Date.now();
    await new SupabaseRunStore(db).recordProviderRequests(runId, [
      { id: 1, workerId: "w0", endpoint: "followers", counter: null, reservedAt: t, completedAt: t + 5, statusCode: 200, billable: true, cacheHit: false },
      { id: 2, workerId: "w0", endpoint: "profile", counter: "secondDegreeBios", reservedAt: t, completedAt: t + 5, statusCode: 404, billable: false, cacheHit: false },
      { id: 3, workerId: "w1", endpoint: "followers", counter: null, reservedAt: t, completedAt: t, statusCode: null, billable: false, cacheHit: true },
    ]);
    const { data } = await db.from("provider_requests").select("worker_id,endpoint,status_code,billable").eq("run_id", runId).order("endpoint");
    expect(data).toEqual([
      { worker_id: "w0", endpoint: "followers", status_code: 200, billable: true },
      { worker_id: "w0", endpoint: "profile", status_code: 404, billable: false },
    ]);
  });

  it("an honest empty run is persisted too", async () => {
    const loner: Actor = { kind: "profile", profileId: idOf.get("demo_loner")! };
    const svc = service();
    const { runId } = await svc.search(loner, SCENARIOS.empty.input);
    await svc.wait(runId);
    const stored = (await service().find(loner, runId))!;
    expect(stored.result.candidates).toEqual([]);
    expect(stored.result.status).toBe("empty");
  });

  it("provider_cache serves a fresh entry and refetches a stale one", async () => {
    const store = new SupabaseCacheStore(db);
    const k = `instagram:${ext("cache_probe")}:mutuals:`;
    let calls = 0;
    const fetch = async () => ({ ids: [`n${++calls}`] });
    expect(await new ProviderCache(store).getOrFetch(k, fetch)).toEqual({ ids: ["n1"] });
    expect(await new ProviderCache(store).getOrFetch(k, fetch)).toEqual({ ids: ["n1"] });
    await store.set(k, { ids: ["old"] }, Date.now() - 2 * 24 * 3600_000);
    expect(await new ProviderCache(store).getOrFetch(k, fetch)).toEqual({ ids: ["n2"] });
  });
});
