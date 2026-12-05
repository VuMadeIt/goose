/**
 * Deterministic fake DiscoveryService over the fixture graph.
 * Follows the real rules (two edges max, blocks, no direct friends, local first,
 * fallback only on shortfall) so other lanes see realistic behaviour.
 * Lucas replaces this with the real adapter; keep its tests passing.
 */
import { DISCOVERY_LIMITS, type Actor, type Candidate, type DiscoveryGoal, type DiscoveryResult, type DiscoveryService } from "../contracts";
import { FIXTURE_BLOCKS, FIXTURE_EXTERNAL_PROFILES, FIXTURE_FRIENDSHIPS, FIXTURE_IDENTITIES, FIXTURE_NOW, FIXTURE_PROFILES, FIXTURE_SOCIAL_EDGES } from "./graph";
import type { InMemoryEventBus } from "./event-bus";

const norm = (s: string) => s.trim().toLowerCase();
const actorId = (a: Actor) => (a.kind === "profile" ? a.profileId : a.guestId);

export function friendsOf(id: string): string[] {
  return FIXTURE_FRIENDSHIPS.filter((f) => f.status === "accepted" && (f.userA === id || f.userB === id)).map((f) => (f.userA === id ? f.userB : f.userA));
}

function score(tags: string[], audience: string[]) {
  const want = new Set(audience.map(norm));
  const hits = tags.map(norm).filter((t) => want.has(t));
  const relevance = hits.length === 0 ? 0 : Math.min(1, 0.5 + 0.25 * (hits.length - 1));
  return { hits, relevance };
}

export type FakeDiscoveryOptions = { bus: InMemoryEventBus; failWorkers?: boolean; stepDelayMs?: number };

export class FakeDiscoveryService implements DiscoveryService {
  private runs = new Map<string, DiscoveryResult>();
  private counter = 0;
  constructor(private opts: FakeDiscoveryOptions) {}

  /** Exposed for tests: local two-edge search with every exclusion rule. */
  localCandidates(senderId: string, input: DiscoveryGoal): Candidate[] {
    const direct = new Set(friendsOf(senderId));
    const blocked = new Set(FIXTURE_BLOCKS.filter((b) => b.blockerId === senderId || b.blockedId === senderId).flatMap((b) => [b.blockerId, b.blockedId]));
    const byId = new Map<string, Candidate>();
    for (const via of direct) {
      for (const target of friendsOf(via)) {
        if (target === senderId || direct.has(target) || blocked.has(target)) continue;
        const p = FIXTURE_PROFILES.find((x) => x.id === target);
        if (!p || !p.discoverable || !p.deliveryOptIn) continue;
        const { hits, relevance } = score(p.interests, input.audience.tags);
        const intermediary = FIXTURE_PROFILES.find((x) => x.id === via)!;
        const existing = byId.get(target);
        const path = { intermediary: { kind: "profile" as const, profileId: via }, edgeKind: "friendship" as const, verified: true };
        if (existing) {
          existing.paths.push(path);
          continue;
        }
        byId.set(target, {
          candidateRowId: `cand_${target}`,
          ref: { kind: "profile", profileId: target },
          // The sender sees who Goose found for them (AGENTS.md privacy rule): their Goose display name.
          displayLabel: p.displayName,
          paths: [path],
          evidence: hits.map((h) => ({ sourceType: "profile_interests" as const, sourceRef: `profile:${target}`, excerptOrSummary: `Shared interest: ${h}`, observedAt: FIXTURE_NOW })),
          relevance,
          routeStrength: 1,
          confidence: p.interests.length ? 0.8 : 0.2,
          isStrong: hits.length > 0,
          missingSignals: p.interests.length ? [] : ["interests", "bio"],
          explanation: hits.length ? `Shares your interest in ${hits[0]}; connected through ${intermediary.displayName}.` : `Connected through ${intermediary.displayName}; interests unknown.`,
          deliveryChannel: "in_app",
        });
      }
    }
    return [...byId.values()].filter((c) => c.relevance > 0).sort((a, b) => b.relevance - a.relevance);
  }

  async search(actor: Actor, input: DiscoveryGoal): Promise<{ runId: string }> {
    const senderId = actorId(actor);
    const runId = `run_${++this.counter}`;
    const scope = [senderId];
    const { bus } = this.opts;
    const wait = () => new Promise((r) => setTimeout(r, this.opts.stepDelayMs ?? 0));
    const started = Date.now();
    this.runs.set(runId, { runId, status: "running", source: "local", candidates: [], strongMatchCount: 0, fallbackUsed: false, limitations: [], usage: { providerRequests: 0, modelCalls: 0, workers: 0, elapsedMs: 0 } });
    bus.publish({ type: "discovery.started", runId, scope, payload: { goal: input.goal } });

    const run = async () => {
      const local = this.localCandidates(senderId, input);
      const strong = local.filter((c) => c.isStrong);
      bus.publish({ type: "discovery.local.completed", runId, scope, payload: { strongMatchCount: strong.length, candidateCount: local.length } });
      await wait();

      let candidates = local;
      let fallbackUsed = false;
      let workers = 0;
      let requests = 0;
      const limitations: string[] = ["Fixture data: not real people."];

      const intermediaries = friendsOf(senderId).filter((f) => FIXTURE_IDENTITIES[f]).slice(0, DISCOVERY_LIMITS.maxIntermediaries);
      if (strong.length < DISCOVERY_LIMITS.strongMatchThreshold && intermediaries.length > 0) {
        fallbackUsed = true;
        bus.publish({ type: "discovery.fallback.started", runId, scope, payload: { shortfall: DISCOVERY_LIMITS.strongMatchThreshold - strong.length } });
        for (const [slot, via] of intermediaries.entries()) {
          const workerId = `${runId}_w${slot}`;
          workers++;
          const label = FIXTURE_PROFILES.find((p) => p.id === via)!.displayName;
          bus.publish({ type: "discovery.intermediary.selected", runId, scope, payload: { intermediaryLabel: label, slot } });
          bus.publish({ type: "discovery.worker.started", runId, scope, payload: { workerId, slot } });
          await wait();
          if (this.opts.failWorkers) {
            bus.publish({ type: "discovery.worker.failed", runId, scope, payload: { workerId, slot, reason: "provider_error" } });
            limitations.push(`Could not explore ${label}'s network (provider error).`);
            continue;
          }
          const ig = FIXTURE_IDENTITIES[via];
          const found = FIXTURE_SOCIAL_EDGES.filter((e) => e.sourceExternalId === ig && e.relationshipType === "mutual")
            .map((e) => FIXTURE_EXTERNAL_PROFILES.find((x) => x.externalId === e.targetExternalId))
            .filter((x): x is NonNullable<typeof x> => !!x);
          requests += 2;
          bus.publish({ type: "discovery.worker.progress", runId, scope, payload: { workerId, profilesScanned: found.length, candidatesFound: found.length, partialNetwork: false } });
          for (const ext of found) {
            const { hits, relevance } = score(ext.interestTags, input.audience.tags);
            if (!hits.length) continue;
            candidates = [...candidates, {
              candidateRowId: `cand_${ext.externalId}`,
              ref: { kind: "external", platform: ext.platform, externalId: ext.externalId },
              displayLabel: `@${ext.username}`, // not on Goose: their public handle
              paths: [{ intermediary: { kind: "profile", profileId: via }, edgeKind: "observed_mutual", verified: false }],
              evidence: [{ sourceType: "bio", sourceRef: `external:${ext.externalId}`, excerptOrSummary: `Public bio mentions ${hits[0]}`, observedAt: FIXTURE_NOW }],
              relevance,
              routeStrength: 0.6,
              confidence: 0.6,
              isStrong: true,
              missingSignals: ["captions"],
              explanation: `Public bio mentions ${hits[0]}; ${label} could pass it on.`,
              deliveryChannel: "forwarded",
            }];
          }
          bus.publish({ type: "discovery.worker.completed", runId, scope, payload: { workerId, slot, candidatesFound: found.length } });
        }
      }

      const top = candidates.sort((a, b) => Number(b.isStrong) - Number(a.isStrong) || b.relevance - a.relevance).slice(0, DISCOVERY_LIMITS.maxResults);
      const strongCount = top.filter((c) => c.isStrong).length;
      const hasExternal = top.some((c) => c.ref.kind === "external");
      const source = hasExternal || fallbackUsed ? "hybrid" : "local";
      if (top.length === 0) limitations.push("No reachable people matched yet. Try asking a friend to pass it on.");
      const status = top.length === 0 ? "empty" : this.opts.failWorkers ? "partial" : "completed";
      this.runs.set(runId, { runId, status, source, candidates: top, strongMatchCount: strongCount, fallbackUsed, limitations, usage: { providerRequests: requests, modelCalls: 0, workers, elapsedMs: Date.now() - started } });
      bus.publish({ type: "discovery.completed", runId, scope, payload: { strongMatchCount: strongCount, source } });
    };
    if (this.opts.stepDelayMs) void run(); else await run();
    return { runId };
  }

  async getResults(_actor: Actor, runId: string): Promise<DiscoveryResult> {
    const r = this.runs.get(runId);
    if (!r) throw new Error(`unknown run ${runId}`);
    return r;
  }

  async cancel(_actor: Actor, runId: string): Promise<void> {
    const r = this.runs.get(runId);
    if (r && r.status === "running") this.runs.set(runId, { ...r, status: "cancelled" });
  }
}
