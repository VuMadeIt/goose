import { describe, expect, it } from "vitest";
import type { Actor, Candidate, Delivery } from "@/shared/contracts";
import { FIXTURE_ACTORS, FakeDiscoveryService, InMemoryEventBus, SCENARIOS } from "@/shared/fixtures";
import { handleGooseChat, RateLimiter } from "../goose-chat/http";
import { fallbackTurn } from "../goose-chat/fallback";
import { handleGet, handlePreview, handleRelease, handleWithdraw, type BottleHttpDeps } from "./http";
import { InMemoryBottleRepo } from "./repo";
import { RealBottleService } from "./service";

const T0 = new Date("2026-12-05T18:00:00.000Z");

function deps(actor: Actor | null): BottleHttpDeps & { discovery: FakeDiscoveryService; bus: InMemoryEventBus } {
  const now = () => T0;
  const bus = new InMemoryEventBus(now);
  const discovery = new FakeDiscoveryService({ bus });
  const delivery = { createDeliveries: async (_b: string, c: Candidate[]) => c.map(() => ({}) as Delivery) };
  const bottles = new RealBottleService({ repo: new InMemoryBottleRepo(), discovery, delivery, events: bus, now });
  return { resolveActor: async () => actor, bottles, discovery, bus, now };
}

async function oneCandidate(d: ReturnType<typeof deps>) {
  const { runId } = await d.discovery.search(FIXTURE_ACTORS.sender, SCENARIOS.sufficient.input);
  const { candidates } = await d.discovery.getResults(FIXTURE_ACTORS.sender, runId);
  return { runId, ids: [candidates[0].candidateRowId] };
}

const post = (body: unknown) => new Request("http://x/api", { method: "POST", body: JSON.stringify(body) });
const draft = (runId: string | null) => ({ body: "Hello pond", audienceDescription: "people", discoveryRunId: runId });

describe("bottle routes", () => {
  it("401 without a session", async () => {
    const res = await handleRelease(post({}), deps(null));
    expect(res.status).toBe(401);
  });

  it("resolves a preset expiry on the server at release time", async () => {
    const d = deps(FIXTURE_ACTORS.sender);
    const { runId, ids } = await oneCandidate(d);
    const res = await handleRelease(post({ draft: draft(runId), selectedCandidateRowIds: ids, expiry: { kind: "preset", hours: 6 }, idempotencyKey: "abcdefgh" }), d);
    expect(res.status).toBe(201);
    const { bottleId } = await res.json();
    const got = await (await handleGet(post({}), bottleId, d)).json();
    expect(got.bottle.expiresAt).toBe("2026-12-06T00:00:00.000Z");
  });

  it("400 for both or neither expiry fields, unknown presets and bad JSON", async () => {
    const d = deps(FIXTURE_ACTORS.sender);
    const { runId, ids } = await oneCandidate(d);
    const base = { draft: draft(runId), selectedCandidateRowIds: ids, idempotencyKey: "abcdefgh" };
    expect((await handleRelease(post(base), d)).status).toBe(400);
    expect((await handleRelease(post({ ...base, expiry: { kind: "preset", hours: 3 } }), d)).status).toBe(400);
    expect((await handleRelease(post({ ...base, expiry: { kind: "preset", hours: 1 }, expiresAt: T0.toISOString() }), d)).status).toBe(400);
    expect((await handleRelease(new Request("http://x", { method: "POST", body: "{" }), d)).status).toBe(400);
  });

  it("preview returns counts only and rejects unknown candidates", async () => {
    const d = deps(FIXTURE_ACTORS.sender);
    const { runId } = await d.discovery.search(FIXTURE_ACTORS.sender, SCENARIOS.sufficient.input);
    const { candidates } = await d.discovery.getResults(FIXTURE_ACTORS.sender, runId);
    const res = await handlePreview(post({ discoveryRunId: runId, selectedCandidateRowIds: [candidates[0].candidateRowId] }), d);
    const json = await res.json();
    expect(json.reach).toEqual({ selected: 1, inApp: 1, viaForward: 0, intermediaries: 1, strong: 1 });
    expect(JSON.stringify(json)).not.toMatch(/demo_/);
    expect((await handlePreview(post({ discoveryRunId: runId, selectedCandidateRowIds: ["nope"] }), d)).status).toBe(400);
  });

  it("withdraw returns 404 for someone else's bottle", async () => {
    const d = deps(FIXTURE_ACTORS.sender);
    const { runId, ids } = await oneCandidate(d);
    const { bottleId } = await (await handleRelease(post({ draft: draft(runId), selectedCandidateRowIds: ids, expiry: { kind: "preset", hours: 1 }, idempotencyKey: "abcdefgh" }), d)).json();
    const other = { ...d, resolveActor: async () => FIXTURE_ACTORS.friendA };
    expect((await handleWithdraw(post({}), bottleId, other)).status).toBe(404);
    const ok = await (await handleWithdraw(post({}), bottleId, d)).json();
    expect(ok.bottle.status).toBe("withdrawn");
  });
});

describe("goose chat route", () => {
  const chat = async (b: unknown) => fallbackTurn((b as { messages: never }).messages, false);
  it("requires a session in production", async () => {
    const res = await handleGooseChat(post({ messages: [{ role: "user", text: "hi" }] }), { resolveActor: async () => null, chat, allowAnonymous: false });
    expect(res.status).toBe(401);
  });
  it("rate limits per caller", async () => {
    const limiter = new RateLimiter(1, 60_000, () => 0);
    const d = { resolveActor: async () => FIXTURE_ACTORS.sender, chat, allowAnonymous: false, limiter };
    expect((await handleGooseChat(post({ messages: [{ role: "user", text: "hi" }] }), d)).status).toBe(200);
    expect((await handleGooseChat(post({ messages: [{ role: "user", text: "hi" }] }), d)).status).toBe(429);
  });
});
