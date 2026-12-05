import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { GooseEvent, type AudienceSpec, type Candidate, type CandidateRef, type DiscoveryResult, type Evidence, type Id } from "@/shared/contracts";
import type { LedgerEntry } from "@/server/providers/budget";
import { rankCandidates, refKey } from "./search";
import { isUuid, must } from "./supabase-graph";

export interface StoredRun {
  senderId: Id;
  result: DiscoveryResult;
  routeLabels: Record<string, string>;
}

/**
 * Durable discovery state (`discovery_runs`, `discovery_candidates`, `candidate_paths`,
 * `candidate_evidence`, `research_events`) so results and replays survive refreshes and other
 * server instances, and W2/J2 can validate selected paths against real rows.
 */
export interface DiscoveryRunStore {
  create(run: { runId: Id; senderId: Id; goal: string; audience: AudienceSpec; deadlineAt: Date }): Promise<void>;
  /** Persists the final result. Returned candidates carry their `discovery_candidates.id`. */
  finish(senderId: Id, result: DiscoveryResult, explored: string[]): Promise<DiscoveryResult>;
  appendEvent(event: GooseEvent): Promise<void>;
  /** The run's provider ledger (`provider_requests`); cache hits are not requests and are skipped. */
  recordProviderRequests(runId: Id, entries: readonly LedgerEntry[]): Promise<void>;
  load(runId: Id): Promise<StoredRun | null>;
  events(runId: Id, senderId: Id, afterSeq: number): Promise<GooseEvent[]>;
}

/** A run still "running" this long after its deadline lost its server; report it honestly. */
type Embedded<T> = T | T[] | null;
const one = <T>(e: Embedded<T>): T | null => (Array.isArray(e) ? (e[0] ?? null) : e);

const ORPHAN_GRACE_MS = 30_000;
const EVIDENCE_TYPES = new Set(["profile_interests", "bio", "caption", "linked_page", "interest_signal", "fixture"]);

type PathRow = {
  edge_kind: "friendship" | "observed_mutual";
  verified: boolean;
  intermediary_profile_id: string | null;
  mid_profile: Embedded<{ display_name: string }>;
  mid_external: Embedded<{ external_id: string; username: string }>;
};
type CandidateRow = {
  id: string;
  candidate_profile_id: string | null;
  relevance: number;
  route_strength: number;
  confidence: number;
  is_strong: boolean;
  external: Embedded<{ external_id: string; username: string }>;
  candidate_profile: Embedded<{ display_name: string }>;
  candidate_paths: PathRow[];
  candidate_evidence: { source_type: Evidence["sourceType"]; source_ref: string; excerpt_or_summary: string; observed_at: string }[];
};

export class SupabaseRunStore implements DiscoveryRunStore {
  constructor(
    private readonly db: SupabaseClient,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async create(run: { runId: Id; senderId: Id; goal: string; audience: AudienceSpec; deadlineAt: Date }) {
    must(
      await this.db.from("discovery_runs").insert({ id: run.runId, sender_id: run.senderId, goal: run.goal, audience_spec: run.audience, deadline_at: run.deadlineAt.toISOString() }),
      "discovery_runs insert",
    );
  }

  /** External ids → `external_profiles.id`, inserting minimal rows for ones Goose has not stored yet. */
  private async externalRowIds(usernames: Map<string, string>): Promise<Map<string, string>> {
    if (!usernames.size) return new Map();
    must(
      await this.db
        .from("external_profiles")
        .upsert([...usernames].map(([external_id, username]) => ({ platform: "instagram", external_id, username })), { onConflict: "platform,external_id", ignoreDuplicates: true }),
      "external_profiles upsert",
    );
    const rows = must<{ id: string; external_id: string }[]>(
      await this.db.from("external_profiles").select("id,external_id").eq("platform", "instagram").in("external_id", [...usernames.keys()]),
      "external_profiles",
    );
    return new Map(rows.map((r) => [r.external_id, r.id]));
  }

  async finish(_senderId: Id, result: DiscoveryResult, explored: string[]): Promise<DiscoveryResult> {
    const ext = new Map<string, string>();
    const addExt = (r: CandidateRef, username?: string) => {
      if (r.kind === "external") ext.set(r.externalId, ext.get(r.externalId) ?? username ?? r.externalId);
    };
    for (const c of result.candidates) {
      addExt(c.ref);
      for (const p of c.paths) addExt(p.intermediary);
    }
    const extIds = await this.externalRowIds(ext);
    const rowIds = new Map(result.candidates.map((c) => [c.candidateRowId, randomUUID()]));

    if (result.candidates.length) {
      must(
        await this.db.from("discovery_candidates").insert(
          result.candidates.map((c) => ({
            id: rowIds.get(c.candidateRowId),
            run_id: result.runId,
            candidate_profile_id: c.ref.kind === "profile" ? c.ref.profileId : null,
            candidate_external_id: c.ref.kind === "external" ? extIds.get(c.ref.externalId) : null,
            relevance: c.relevance,
            route_strength: c.routeStrength,
            confidence: c.confidence,
            is_strong: c.isStrong,
          })),
        ),
        "discovery_candidates insert",
      );
      const paths = result.candidates.flatMap((c) =>
        c.paths.map((p) => ({
          candidate_row_id: rowIds.get(c.candidateRowId),
          intermediary_profile_id: p.intermediary.kind === "profile" ? p.intermediary.profileId : null,
          intermediary_external_id: p.intermediary.kind === "external" ? extIds.get(p.intermediary.externalId) : null,
          edge_kind: p.edgeKind,
          verified: p.verified,
        })),
      );
      if (paths.length) must(await this.db.from("candidate_paths").insert(paths), "candidate_paths insert");
      const evidence = result.candidates.flatMap((c) =>
        c.evidence.filter((e) => EVIDENCE_TYPES.has(e.sourceType)).map((e) => ({ candidate_row_id: rowIds.get(c.candidateRowId), source_type: e.sourceType, source_ref: e.sourceRef, excerpt_or_summary: e.excerptOrSummary.slice(0, 500), observed_at: e.observedAt })),
      );
      if (evidence.length) must(await this.db.from("candidate_evidence").insert(evidence), "candidate_evidence insert");
    }

    must(
      await this.db
        .from("discovery_runs")
        .update({
          status: result.status,
          source: result.source,
          strong_match_count: result.strongMatchCount,
          fallback_used: result.fallbackUsed,
          explored_intermediaries: explored.slice(0, 3),
          limitations: result.limitations,
          usage_summary: result.usage,
          completed_at: this.now().toISOString(),
        })
        .eq("id", result.runId),
      "discovery_runs update",
    );
    return { ...result, candidates: result.candidates.map((c) => ({ ...c, candidateRowId: rowIds.get(c.candidateRowId)! })) };
  }

  async appendEvent(e: GooseEvent) {
    if (!("runId" in e) || !e.runId) return;
    must(await this.db.from("research_events").insert({ run_id: e.runId, seq: e.seq, type: e.type, payload: e.payload, created_at: e.createdAt }), "research_events insert");
  }

  async recordProviderRequests(runId: Id, entries: readonly LedgerEntry[]) {
    const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());
    const rows = entries
      .filter((e) => !e.cacheHit)
      .map((e) => ({ run_id: runId, worker_id: e.workerId, endpoint: e.endpoint, status_code: e.statusCode, billable: e.billable, reserved_at: iso(e.reservedAt), completed_at: iso(e.completedAt) }));
    for (let i = 0; i < rows.length; i += 500) must(await this.db.from("provider_requests").insert(rows.slice(i, i + 500)), "provider_requests insert");
  }

  async load(runId: Id): Promise<StoredRun | null> {
    if (!isUuid(runId)) return null;
    const run = must<{
      sender_id: string;
      status: DiscoveryResult["status"];
      source: DiscoveryResult["source"];
      strong_match_count: number;
      fallback_used: boolean;
      limitations: string[];
      usage_summary: Partial<DiscoveryResult["usage"]>;
      deadline_at: string;
    } | null>(await this.db.from("discovery_runs").select("sender_id,status,source,strong_match_count,fallback_used,limitations,usage_summary,deadline_at").eq("id", runId).maybeSingle(), "discovery_runs");
    if (!run) return null;
    const rows = must(
      (await this.db
        .from("discovery_candidates")
        .select(
          "id,candidate_profile_id,relevance,route_strength,confidence,is_strong,external:external_profiles(external_id,username),candidate_profile:profiles(display_name),candidate_paths(edge_kind,verified,intermediary_profile_id,mid_profile:profiles(display_name),mid_external:external_profiles(external_id,username)),candidate_evidence(source_type,source_ref,excerpt_or_summary,observed_at)",
        )
        .eq("run_id", runId)) as unknown as { data: CandidateRow[] | null; error: { message: string } | null },
      "discovery_candidates",
    );
    const routeLabels: Record<string, string> = {};
    const candidates: Candidate[] = rows.map((r) => {
      const ref: CandidateRef = r.candidate_profile_id ? { kind: "profile", profileId: r.candidate_profile_id } : { kind: "external", platform: "instagram", externalId: one(r.external)!.external_id };
      const paths = r.candidate_paths.map((p) => {
        const midProfile = one(p.mid_profile);
        const midExternal = one(p.mid_external);
        const intermediary: CandidateRef = p.intermediary_profile_id ? { kind: "profile", profileId: p.intermediary_profile_id } : { kind: "external", platform: "instagram", externalId: midExternal!.external_id };
        routeLabels[refKey(intermediary)] = midProfile?.display_name ?? (midExternal ? `@${midExternal.username}` : "a mutual");
        return { intermediary, edgeKind: p.edge_kind, verified: p.verified };
      });
      const via = paths[0] ? routeLabels[refKey(paths[0].intermediary)] : "a mutual";
      const inApp = ref.kind === "profile";
      return {
        candidateRowId: r.id,
        ref,
        displayLabel: inApp ? (one(r.candidate_profile)?.display_name ?? "Someone from your flock") : `@${one(r.external)!.username}`,
        paths,
        evidence: r.candidate_evidence.map((e) => ({ sourceType: e.source_type, sourceRef: e.source_ref, excerptOrSummary: e.excerpt_or_summary, observedAt: new Date(e.observed_at).toISOString() })),
        relevance: r.relevance,
        routeStrength: r.route_strength,
        confidence: r.confidence,
        isStrong: r.is_strong,
        missingSignals: [],
        explanation: inApp ? `Connected through ${via}.` : `${via} could pass it on.`,
        deliveryChannel: inApp ? "in_app" : "forwarded",
      };
    });
    const orphaned = run.status === "running" && this.now().getTime() > Date.parse(run.deadline_at) + ORPHAN_GRACE_MS;
    const usage = { providerRequests: 0, modelCalls: 0, workers: 0, elapsedMs: 0, ...run.usage_summary };
    return {
      senderId: run.sender_id,
      routeLabels,
      result: {
        runId,
        status: orphaned ? "failed" : run.status,
        source: run.source,
        candidates: rankCandidates(candidates).slice(0, 5),
        strongMatchCount: run.strong_match_count,
        fallbackUsed: run.fallback_used,
        limitations: orphaned ? [...run.limitations, "This search was interrupted before it finished; nothing was guessed."] : run.limitations,
        usage,
      },
    };
  }

  async events(runId: Id, senderId: Id, afterSeq: number): Promise<GooseEvent[]> {
    if (!isUuid(runId)) return [];
    const rows = must<{ id: string; seq: number; type: string; payload: unknown; created_at: string }[]>(
      await this.db.from("research_events").select("id,seq,type,payload,created_at").eq("run_id", runId).gt("seq", afterSeq).order("seq"),
      "research_events",
    );
    return rows.flatMap((r) => {
      const e = GooseEvent.safeParse({ id: r.id, type: r.type, seq: r.seq, createdAt: new Date(r.created_at).toISOString(), scope: [senderId], runId, payload: r.payload });
      return e.success ? [e.data] : [];
    });
  }
}
