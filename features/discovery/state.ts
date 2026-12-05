import type { CandidatePath, CandidateRef, DiscoveryResult, GooseEvent } from "@/shared/contracts";

export type DiscoveryEvent = Extract<GooseEvent, { type: `discovery.${string}` }>;
/** GET /api/discovery/[id]: the contract result plus labels the sender already knows for each route. */
export type DiscoveryView = DiscoveryResult & { routeLabels: Record<string, string> };

const refKey = (r: CandidateRef) => (r.kind === "profile" ? `p:${r.profileId}` : `x:${r.platform}:${r.externalId}`);
export const routeLabel = (labels: Record<string, string>, p: CandidatePath) => labels[refKey(p.intermediary)] ?? "a mutual";

export type WorkerPhase = "selected" | "running" | "completed" | "failed";

export interface IslandState {
  slot: 0 | 1 | 2;
  label: string;
  phase: WorkerPhase;
  profilesScanned: number;
  candidatesFound: number;
  partialNetwork: boolean;
  failReason: string | null;
}

export type RunPhase = "idle" | "local" | "researching" | "completed" | "cancelled" | "failed";

export interface RunView {
  runId: string | null;
  phase: RunPhase;
  lastSeq: number;
  threshold: number;
  local: { strongMatchCount: number; candidateCount: number } | null;
  shortfall: number | null;
  islands: IslandState[];
  budgetLimits: string[];
  completed: { strongMatchCount: number; source: string } | null;
  log: { seq: number; at: string; text: string }[];
  result: DiscoveryView | null;
}

export const initialRunView = (): RunView => ({
  runId: null,
  phase: "idle",
  lastSeq: 0,
  threshold: 3,
  local: null,
  shortfall: null,
  islands: [],
  budgetLimits: [],
  completed: null,
  log: [],
  result: null,
});

const LIMIT_TEXT: Record<string, string> = {
  provider_requests: "request budget",
  first_degree_bios: "friend-profile budget",
  second_degree_bios: "profile budget",
  media_pages: "caption budget",
  tool_rounds: "research step limit",
  deadline: "time limit",
};

const plural = (n: number, w: string, many = `${w}s`) => `${n} ${n === 1 ? w : many}`;

/** Pure reducer over real events only. Replays are idempotent: seq ≤ lastSeq is ignored. */
export function applyEvent(state: RunView, e: DiscoveryEvent): RunView {
  if (e.seq <= state.lastSeq) return state;
  const s: RunView = { ...state, runId: e.runId, lastSeq: e.seq, islands: state.islands.map((i) => ({ ...i })) };
  const island = (slot: number) => s.islands.find((i) => i.slot === slot);
  let text: string | null = null;
  switch (e.type) {
    case "discovery.started":
      s.phase = "local";
      text = "Looking through your Goose friends first.";
      break;
    case "discovery.local.completed":
      s.local = e.payload;
      text = `Found ${plural(e.payload.strongMatchCount, "strong match", "strong matches")} among friends of friends.`;
      break;
    case "discovery.fallback.started":
      s.phase = "researching";
      s.shortfall = e.payload.shortfall;
      text = `Asking around to find ${e.payload.shortfall} more.`;
      break;
    case "discovery.intermediary.selected":
      s.islands.push({
        slot: e.payload.slot as 0 | 1 | 2,
        label: e.payload.intermediaryLabel,
        phase: "selected",
        profilesScanned: 0,
        candidatesFound: 0,
        partialNetwork: false,
        failReason: null,
      });
      text = `Heading toward ${e.payload.intermediaryLabel}'s shore.`;
      break;
    case "discovery.worker.started": {
      const i = island(e.payload.slot);
      if (i) i.phase = "running";
      break;
    }
    case "discovery.worker.progress": {
      const i = s.islands.find((x) => `w${x.slot}` === e.payload.workerId);
      if (i) Object.assign(i, { profilesScanned: e.payload.profilesScanned, candidatesFound: e.payload.candidatesFound, partialNetwork: e.payload.partialNetwork });
      break;
    }
    case "discovery.worker.completed": {
      const i = island(e.payload.slot);
      if (i) Object.assign(i, { phase: "completed", candidatesFound: e.payload.candidatesFound });
      text = i
        ? e.payload.candidatesFound
          ? `${i.label}'s circle: ${e.payload.candidatesFound === 1 ? "1 promising person" : `${e.payload.candidatesFound} promising people`}.`
          : `${i.label}'s circle: nothing clear enough.`
        : null;
      break;
    }
    case "discovery.worker.failed": {
      const i = island(e.payload.slot);
      if (i) Object.assign(i, { phase: "failed", failReason: e.payload.reason });
      text = i ? `${i.label}'s circle couldn't be searched (${e.payload.reason.replace("_", " ")}).` : null;
      break;
    }
    case "discovery.budget.exhausted":
      s.budgetLimits = [...s.budgetLimits, e.payload.limit];
      text = `Reached the ${LIMIT_TEXT[e.payload.limit] ?? e.payload.limit}.`;
      break;
    case "discovery.completed":
      s.phase = "completed";
      s.completed = e.payload;
      text = e.payload.strongMatchCount
        ? `Done: ${plural(e.payload.strongMatchCount, "strong match", "strong matches")}.`
        : "Done. Nobody clear yet; a friend could forward it.";
      break;
    case "discovery.cancelled":
      s.phase = "cancelled";
      text = "Stopped.";
      break;
  }
  if (text) s.log = [...s.log, { seq: e.seq, at: e.createdAt, text }];
  return s;
}
