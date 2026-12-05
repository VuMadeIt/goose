import { z } from "zod";
import type { AudienceSpec } from "@/shared/contracts";
import { DEFAULT_LOCAL_CONFIG } from "@/server/discovery/local/config";
import { scoreAgainstAudience } from "@/server/discovery/local/scoring";
import { isReservation } from "@/server/providers/budget";
import { BudgetDenied, type BudgetedProvider } from "@/server/providers/service";
import { ProviderError } from "@/server/providers/types";
import { LinkRejected, type LinkedPage } from "./link";
import type { ModelTool } from "./model";
import type { CandidateRegistry, IntermediaryInfo, Limitation } from "./registry";

export interface WorkerState {
  mutualsLoaded: boolean;
  mutualsFound: number;
  partialNetwork: boolean;
  privateNetwork: boolean;
  enriched: Set<string>;
  postsFetched: Set<string>;
  linksRead: Set<string>;
  signalsFetched: Set<string>;
  shortlist: Set<string>;
  finished: { outcome: "found" | "insufficient_evidence" } | null;
  limitations: Limitation[];
  budgetHit: boolean;
}

export interface WorkerContext {
  workerId: string;
  intermediary: IntermediaryInfo;
  audience: AudienceSpec;
  providers: BudgetedProvider;
  registry: CandidateRegistry;
  /** Drops linked Goose profiles that are blocked, opted out, already friends or already reached. */
  filterTargets: (externalIds: string[]) => Promise<Set<string>>;
  /** Sender, sender's first degree and the selected intermediaries: never second-degree targets. */
  excludedExternalIds: Set<string>;
  state: WorkerState;
  /** SSRF-guarded page reader; null keeps `research_link` disabled. */
  fetchLink?: ((url: string) => Promise<LinkedPage>) | null;
}

export const newWorkerState = (): WorkerState => ({
  mutualsLoaded: false,
  mutualsFound: 0,
  partialNetwork: false,
  privateNetwork: false,
  enriched: new Set(),
  postsFetched: new Set(),
  linksRead: new Set(),
  signalsFetched: new Set(),
  shortlist: new Set(),
  finished: null,
  limitations: [],
  budgetHit: false,
});

const Cid = z.string().min(1).max(64);
export const ToolInputs = {
  get_mutuals: z.object({ intermediaryId: Cid }).strict(),
  get_profile: z.object({ candidateId: Cid }).strict(),
  get_recent_posts: z.object({ candidateId: Cid }).strict(),
  research_link: z.object({ candidateId: Cid }).strict(),
  get_interest_signals: z.object({ candidateId: Cid }).strict(),
  rank_candidates: z.object({ candidateIds: z.array(Cid).min(1).max(50) }).strict(),
  finish_research: z
    .object({ candidateIds: z.array(Cid).max(10), outcome: z.enum(["found", "insufficient_evidence"]) })
    .strict(),
} as const;
export type ToolName = keyof typeof ToolInputs;

const id = { type: "string", description: "Candidate ID exactly as returned by get_mutuals." };
export const WORKER_TOOLS: ModelTool[] = [
  {
    name: "get_mutuals",
    description: "List people who mutually follow your assigned intermediary. Only your assigned intermediaryId is allowed.",
    input_schema: { type: "object", properties: { intermediaryId: { type: "string" } }, required: ["intermediaryId"] },
  },
  {
    name: "get_profile",
    description: "Fetch a candidate's public bio. Limited budget: pick promising candidates.",
    input_schema: { type: "object", properties: { candidateId: id }, required: ["candidateId"] },
  },
  {
    name: "get_recent_posts",
    description: "Fetch up to 5 recent public captions for a candidate. Very limited budget.",
    input_schema: { type: "object", properties: { candidateId: id }, required: ["candidateId"] },
  },
  {
    name: "get_interest_signals",
    description: "Weak evidence: public bios of a few accounts a candidate follows. Only for candidates whose profile you fetched. Run-wide limit of 5.",
    input_schema: { type: "object", properties: { candidateId: id }, required: ["candidateId"] },
  },
  {
    name: "rank_candidates",
    description: "Deterministic relevance scores for candidates using the evidence fetched so far.",
    input_schema: {
      type: "object",
      properties: { candidateIds: { type: "array", items: id, maxItems: 50 } },
      required: ["candidateIds"],
    },
  },
  {
    name: "finish_research",
    description: "Finish with your shortlist (max 10). Use outcome insufficient_evidence when nobody clearly fits.",
    input_schema: {
      type: "object",
      properties: {
        candidateIds: { type: "array", items: id, maxItems: 10 },
        outcome: { type: "string", enum: ["found", "insufficient_evidence"] },
      },
      required: ["candidateIds", "outcome"],
    },
  },
];

export const RESEARCH_LINK_TOOL: ModelTool = {
  name: "research_link",
  description: "Read a short summary of the public page the candidate's own profile links to (portfolio, project). Only after get_profile. Run-wide limit of 5.",
  input_schema: { type: "object", properties: { candidateId: id }, required: ["candidateId"] },
};

export const workerTools = (ctx: Pick<WorkerContext, "fetchLink">) => (ctx.fetchLink ? [...WORKER_TOOLS, RESEARCH_LINK_TOOL] : WORKER_TOOLS);

/** Counters for optional research; running out only ends that tool, not the worker. */
const OPTIONAL_LIMITS = new Set(["interestSignalPages", "linkedPageReads"]);

export type ToolResult = { ok: true; data: unknown } | { ok: false; error: string };

const clip = (s: string | null | undefined, n: number) => (s ? (s.length > n ? `${s.slice(0, n)}…` : s) : null);

export function scoreCandidate(ctx: WorkerContext, candidateId: string) {
  return scoreAgainstAudience(ctx.audience, ctx.registry.fieldsFor(candidateId));
}

/**
 * Every tool call is validated, scope-checked and budgeted here, by the backend. No tool can
 * send a message, create a friendship, or touch an account outside the assigned network.
 */
export async function executeTool(ctx: WorkerContext, name: string, rawInput: unknown): Promise<ToolResult> {
  if (!(name in ToolInputs)) return { ok: false, error: `Unknown tool ${name}` };
  const parsed = ToolInputs[name as ToolName].safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: `Invalid input: ${parsed.error.issues[0]?.message ?? "bad shape"}` };
  const input = parsed.data as Record<string, unknown>;
  const { state, registry, workerId } = ctx;
  const scoped = (cid: string) => registry.inScope(workerId, cid);

  try {
    switch (name as ToolName) {
      case "get_mutuals": {
        if (input.intermediaryId !== ctx.intermediary.externalId) return { ok: false, error: "Out of scope: not your assigned intermediary" };
        await loadMutuals(ctx);
        const ids = registry.scopeOf(workerId);
        return {
          ok: true,
          data: {
            count: ids.length,
            partial: state.partialNetwork,
            private: state.privateNetwork,
            candidates: ids.slice(0, 100).map((cid) => ({ candidateId: cid, username: registry.get(cid)?.username ?? null })),
          },
        };
      }
      case "get_profile": {
        const cid = input.candidateId as string;
        if (!scoped(cid)) return { ok: false, error: "Out of scope candidate" };
        const p = await ctx.providers.getProfile(cid, { workerId, counter: "secondDegreeBios" });
        registry.setBio(cid, p);
        state.enriched.add(cid);
        return { ok: true, data: { candidateId: cid, bio: clip(p.bio, 300), isPrivate: p.isPrivate } };
      }
      case "get_recent_posts": {
        const cid = input.candidateId as string;
        if (!scoped(cid)) return { ok: false, error: "Out of scope candidate" };
        const posts = await ctx.providers.getRecentPosts(cid, workerId);
        registry.setPosts(cid, posts);
        state.postsFetched.add(cid);
        return { ok: true, data: { candidateId: cid, captions: posts.map((p) => clip(p.caption, 200)).filter(Boolean) } };
      }
      case "research_link": {
        const cid = input.candidateId as string;
        if (!ctx.fetchLink) return { ok: false, error: "research_link is disabled" };
        if (!scoped(cid)) return { ok: false, error: "Out of scope candidate" };
        if (!state.enriched.has(cid)) return { ok: false, error: "Fetch the profile first" };
        const c = registry.get(cid);
        if (c?.linked) return { ok: true, data: { candidateId: cid, summary: clip(c.linked.text, 300) } };
        const url = c?.bio?.externalUrl;
        if (!url || state.linksRead.has(cid)) return { ok: false, error: "No readable linked page" };
        state.linksRead.add(cid);
        const r = ctx.providers.ledger.reserve({ endpoint: "linked_page", workerId, counter: "linkedPageReads" });
        if (!isReservation(r)) throw new BudgetDenied(r.denied);
        try {
          const page = await ctx.fetchLink(url);
          ctx.providers.ledger.complete(r, { statusCode: 200, billable: false });
          registry.setLinkedPage(cid, { url: page.url, text: [page.title, page.text].filter(Boolean).join(" — ").slice(0, 1000) });
          return { ok: true, data: { candidateId: cid, title: page.title, summary: clip(page.text, 300) } };
        } catch (e) {
          ctx.providers.ledger.complete(r, { statusCode: null, billable: false });
          if (e instanceof LinkRejected) return { ok: false, error: `Link not read: ${e.reason}` };
          throw e;
        }
      }
      case "get_interest_signals": {
        const cid = input.candidateId as string;
        if (!scoped(cid)) return { ok: false, error: "Out of scope candidate" };
        if (!state.enriched.has(cid)) return { ok: false, error: "Only for candidates whose profile you fetched" };
        if (registry.get(cid)?.bio?.isPrivate) return { ok: false, error: "Private account" };
        state.signalsFetched.add(cid);
        // Followed accounts never become candidates or hops; only their public bios are kept.
        const followed = await ctx.providers.getFollowingSample(cid, workerId);
        const values = followed
          .map((p) => [p.fullName, p.bio].filter(Boolean).join(" — "))
          .filter((v) => v.trim())
          .slice(0, 30)
          .map((v) => clip(v, 160)!);
        registry.setInterestSignals(cid, values);
        const s = scoreCandidate(ctx, cid);
        return { ok: true, data: { candidateId: cid, signals: values.length, matchedTags: s.matchedTags } };
      }
      case "rank_candidates": {
        const ids = (input.candidateIds as string[]).filter(scoped);
        return {
          ok: true,
          data: ids
            .map((cid) => {
              const s = scoreCandidate(ctx, cid);
              return { candidateId: cid, relevance: s.relevance, matchedTags: s.matchedTags, evidenceCount: s.evidence.length, unknown: s.unknown };
            })
            .sort((a, b) => b.relevance - a.relevance),
        };
      }
      case "finish_research": {
        const ids = input.candidateIds as string[];
        const rejected = ids.filter((cid) => !scoped(cid));
        for (const cid of ids) if (scoped(cid)) state.shortlist.add(cid);
        state.finished = { outcome: input.outcome as "found" | "insufficient_evidence" };
        return { ok: true, data: { accepted: ids.length - rejected.length, rejected: rejected.length } };
      }
    }
  } catch (e) {
    if (e instanceof BudgetDenied) {
      if (OPTIONAL_LIMITS.has(e.limit)) return { ok: false, error: `Budget exhausted (${e.limit}).` };
      state.budgetHit = true;
      return { ok: false, error: `Budget exhausted (${e.limit}). Finish with what you have.` };
    }
    if (e instanceof ProviderError) return { ok: false, error: `Provider error: ${e.kind}` };
    throw e;
  }
}

export async function loadMutuals(ctx: WorkerContext): Promise<void> {
  const { state } = ctx;
  if (state.mutualsLoaded) return;
  const m = await ctx.providers.getMutuals(ctx.intermediary.externalId, ctx.workerId);
  state.mutualsLoaded = true;
  state.partialNetwork = !m.complete;
  state.privateNetwork = m.limitation === "private_network";
  if (m.limitation === "budget_exhausted") state.budgetHit = true;
  if (m.limitation === "private_network" || m.limitation === "provider_failed") {
    state.limitations.push({
      code: m.limitation,
      message:
        m.limitation === "private_network"
          ? `${ctx.intermediary.label}'s network isn't public, so it wasn't searched.`
          : `Couldn't load ${ctx.intermediary.label}'s network.`,
    });
  } else if (!m.complete) {
    state.limitations.push({ code: "partial_network", message: `Only part of ${ctx.intermediary.label}'s network was visible.` });
  }
  const candidates = m.profiles.filter((p) => !ctx.excludedExternalIds.has(p.externalId));
  const allowed = await ctx.filterTargets(candidates.map((p) => p.externalId));
  const kept = candidates.filter((p) => allowed.has(p.externalId));
  ctx.registry.addObserved(ctx.workerId, ctx.intermediary, kept);
  state.mutualsFound = kept.length;
}

export const STRONG_RELEVANCE = DEFAULT_LOCAL_CONFIG.strongRelevance;
export const MIN_RELEVANCE = DEFAULT_LOCAL_CONFIG.minRelevance;
