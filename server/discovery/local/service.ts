import { randomUUID } from "node:crypto";
import { DISCOVERY_LIMITS, DiscoveryGoal, type Actor, type AudienceSpec, type Candidate, type DiscoveryResult, type DiscoveryService, type Id } from "@/shared/contracts";
import { DEFAULT_LOCAL_CONFIG } from "./config";
import type { DiscoveryEventSink, NewDiscoveryEvent } from "./events";
import type { DiscoveryGraph } from "./graph";
import { rankCandidates, refKey, searchLocal, type LocalSearchResult } from "./search";

export interface FallbackInput {
  runId: Id;
  senderId: Id;
  audience: AudienceSpec;
  local: LocalSearchResult;
  shortfall: number;
  signal: AbortSignal;
  deadlineAt: number;
  emit: (e: NewDiscoveryEvent) => void;
}

export interface FallbackOutput {
  candidates: Candidate[];
  limitations: string[];
  providerRequests: number;
  modelCalls: number;
  workers: number;
  /** A worker failed, a budget ran out or the deadline hit. */
  partial: boolean;
  routeLabels?: Record<string, string>;
}

/** The research swarm (L2) plugs in here. L1 never calls a provider itself. */
export type DiscoveryFallback = (input: FallbackInput) => Promise<FallbackOutput>;

export interface DiscoveryServiceDeps {
  graph: DiscoveryGraph;
  events: DiscoveryEventSink;
  fallback?: DiscoveryFallback | null;
  now?: () => Date;
  deadlineMs?: number;
}

interface Run {
  senderId: Id;
  result: DiscoveryResult;
  controller: AbortController;
  cancelledByUser: boolean;
  done: Promise<void>;
  routeLabels: Record<string, string>;
}

const actorId = (a: Actor) => (a.kind === "profile" ? a.profileId : a.guestId);

/** Real DiscoveryService: local graph first, the swarm only for the shortfall. */
export class GooseDiscoveryService implements DiscoveryService {
  private runs = new Map<Id, Run>();
  constructor(private readonly deps: DiscoveryServiceDeps) {}

  async search(actor: Actor, raw: DiscoveryGoal): Promise<{ runId: Id }> {
    if (actor.kind !== "profile") throw new Error("Only signed-in profiles can search");
    const input = DiscoveryGoal.parse(raw);
    const runId = randomUUID();
    const senderId = actorId(actor);
    const controller = new AbortController();
    const result: DiscoveryResult = { runId, status: "running", source: "local", candidates: [], strongMatchCount: 0, fallbackUsed: false, limitations: [], usage: { providerRequests: 0, modelCalls: 0, workers: 0, elapsedMs: 0 } };
    const run: Run = { senderId, result, controller, cancelledByUser: false, done: Promise.resolve(), routeLabels: {} };
    this.runs.set(runId, run);
    this.emit(runId, senderId, { type: "discovery.started", payload: { goal: input.goal } });
    run.done = this.execute(run, input).catch(() => {
      run.result = { ...run.result, status: "failed", limitations: [...run.result.limitations, "Discovery failed unexpectedly; nothing was guessed."] };
    });
    return { runId };
  }

  /** Test/dev helper: resolves when the run has finished. */
  async wait(runId: Id): Promise<DiscoveryResult | null> {
    const r = this.runs.get(runId);
    if (!r) return null;
    await r.done;
    return r.result;
  }

  isAuthorized(actor: Actor, runId: Id) {
    return this.runs.get(runId)?.senderId === actorId(actor);
  }

  async getResults(actor: Actor, runId: Id): Promise<DiscoveryResult> {
    const r = this.runs.get(runId);
    if (!r || r.senderId !== actorId(actor)) throw new Error("Run not found");
    return r.result;
  }

  /** Labels for each candidate path's intermediary, keyed by refKey. Sender only. */
  routeLabels(actor: Actor, runId: Id): Record<string, string> {
    const r = this.runs.get(runId);
    return r && r.senderId === actorId(actor) ? r.routeLabels : {};
  }

  async cancel(actor: Actor, runId: Id): Promise<void> {
    const r = this.runs.get(runId);
    if (!r || r.senderId !== actorId(actor) || r.result.status !== "running") return;
    r.cancelledByUser = true;
    r.controller.abort();
  }

  private emit(runId: Id, senderId: Id, e: Omit<NewDiscoveryEvent, "runId" | "scope">) {
    this.deps.events.publish({ ...e, runId, scope: [senderId] } as NewDiscoveryEvent);
  }

  private async execute(run: Run, input: DiscoveryGoal) {
    const started = Date.now();
    const { runId } = run.result;
    const { senderId } = run;
    const local = await searchLocal({ senderId, audience: input.audience }, this.deps.graph, { now: this.deps.now?.() });
    this.emit(runId, senderId, { type: "discovery.local.completed", payload: { strongMatchCount: local.strongMatchCount, candidateCount: local.candidates.length } });
    const limitations: string[] = this.deps.graph.isFixture ? ["Fixture data: not real people."] : [];
    run.routeLabels = { ...local.routeLabels };
    let candidates = local.candidates;
    let fallbackUsed = false;
    let partial = false;
    const usage = { providerRequests: 0, modelCalls: 0, workers: 0, elapsedMs: 0 };

    if (!local.sufficient) {
      const shortfall = DEFAULT_LOCAL_CONFIG.sufficiencyThreshold - local.strongMatchCount;
      if (!local.hasRoutes) limitations.push("You have no friends or mutuals on Goose yet, so there is no one to ask.");
      else if (!this.deps.fallback) limitations.push("Research is unavailable right now; showing friends-of-friends only.");
      else {
        fallbackUsed = true;
        this.emit(runId, senderId, { type: "discovery.fallback.started", payload: { shortfall } });
        const deadlineMs = Math.min(this.deps.deadlineMs ?? DISCOVERY_LIMITS.deadlineMs, DISCOVERY_LIMITS.deadlineMs);
        const timer = setTimeout(() => run.controller.abort(), deadlineMs);
        try {
          const out = await this.deps.fallback({ runId, senderId, audience: input.audience, local, shortfall, signal: run.controller.signal, deadlineAt: started + deadlineMs, emit: (e) => this.deps.events.publish(e) });
          candidates = mergeCandidates(local.candidates, out.candidates, DEFAULT_LOCAL_CONFIG.maxResults);
          limitations.push(...out.limitations);
          Object.assign(run.routeLabels, out.routeLabels);
          Object.assign(usage, { providerRequests: out.providerRequests, modelCalls: out.modelCalls, workers: out.workers });
          partial = out.partial;
        } finally {
          clearTimeout(timer);
        }
      }
    }

    const strongMatchCount = candidates.filter((c) => c.isStrong).length;
    // Cached social edges are database rows, so only a research run makes a result hybrid.
    const source = fallbackUsed ? (local.candidates.length ? "hybrid" : "external") : "local";
    if (!candidates.length) limitations.push("No reachable people matched yet. A friend could pass your message on by hand.");
    usage.elapsedMs = Date.now() - started;
    const status = run.cancelledByUser ? "cancelled" : !candidates.length ? "empty" : partial ? "partial" : "completed";
    run.result = { runId, status, source, candidates, strongMatchCount, fallbackUsed, limitations: [...new Set(limitations)], usage };
    if (run.cancelledByUser) this.emit(runId, senderId, { type: "discovery.cancelled", payload: { reason: "user" } });
    else this.emit(runId, senderId, { type: "discovery.completed", payload: { strongMatchCount, source } });
  }
}

/** Strong local matches stay first; duplicates merge their paths; fallback fills the rest. */
export function mergeCandidates(local: Candidate[], external: Candidate[], max: number): Candidate[] {
  const byKey = new Map<string, Candidate>();
  for (const c of [...local, ...external]) {
    const k = refKey(c.ref);
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, { ...c, paths: [...c.paths] });
      continue;
    }
    const seen = new Set(prev.paths.map((p) => JSON.stringify(p.intermediary) + p.edgeKind));
    const evidence = prev.evidence.length >= c.evidence.length ? prev.evidence : c.evidence;
    byKey.set(k, {
      ...(c.relevance > prev.relevance ? c : prev),
      paths: [...prev.paths, ...c.paths.filter((p) => !seen.has(JSON.stringify(p.intermediary) + p.edgeKind))],
      evidence,
      isStrong: prev.isStrong || c.isStrong,
    });
  }
  return rankCandidates([...byKey.values()]).slice(0, max);
}
