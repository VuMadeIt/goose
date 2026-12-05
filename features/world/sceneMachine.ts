/**
 * Goose scene state machine (W1, spec §4 "Animation implementation").
 *
 * Real events drive every transition; animation only reports when a clip finished
 * (`anim.done`). Replayed events (reconnect/reload) jump straight to their resting state
 * and never re-play an arrival that already played. Multiple bottles are queued visual
 * events for one goose, not several geese.
 */
import type { GooseEvent } from "@/shared/contracts";

export const GOOSE_MODES = ["idle", "listening", "preparing", "departing", "away", "returning", "delivering", "celebrating", "expired"] as const;
export type GooseMode = (typeof GOOSE_MODES)[number];

export type Arrival = {
  eventId: string;
  bottleId: string;
  deliveryId: string;
  conversationId: string;
  /** The return trip already played before a reload: rest at the dock with the envelope instead. */
  tripPlayed?: boolean;
};
export type IslandStatus = "dim" | "lit" | "done" | "failed";
export type Island = {
  slot: 0 | 1 | 2;
  status: IslandStatus;
  label: string | null;
  workerId: string | null;
  /** From the worker's own progress events: people it looked at in this friend's network, and how many it kept. */
  scanned: number;
  kept: number;
};

export type SceneState = {
  mode: GooseMode;
  /** Released bottles that are still active (no expiry/withdrawal seen). */
  activeBottles: string[];
  /** Real replies waiting to be carried home, oldest first. */
  queue: Arrival[];
  /** The arrival being carried or waiting to be opened. */
  current: Arrival | null;
  /** Research islands for the current discovery run. */
  islands: Island[];
  runId: string | null;
  /** Canonical event ids already applied (dedupes reconnect replays). */
  seen: string[];
  /** Arrival event ids whose return trip already played (persisted across reloads). */
  played: string[];
  /** Arrival event ids the sender already opened or read (persisted). Never shown again. */
  opened: string[];
  /** True when the latest mode change came from replayed history: show it without travel. */
  instant: boolean;
  /** Bottle ids that got at least one real reply. */
  replied: string[];
  /** Bottle ids this actor released. A reply only comes home to the goose that carried it out. */
  sent: string[];
  /** Bottle ids whose quiet expiry ripple should show once. */
  ripples: string[];
};

export type SceneInput =
  | { type: "ui.listening"; on: boolean }
  | { type: "ui.preparing" }
  | { type: "ui.release_failed" }
  | { type: "ui.envelope_opened" }
  /** The sender read this conversation somewhere else (e.g. the inbox). */
  | { type: "ui.read"; conversationId: string }
  | { type: "anim.done"; mode: GooseMode }
  | { type: "ripple.done"; bottleId: string }
  | { type: "event"; event: GooseEvent; replay?: boolean };

const darkIslands = (): Island[] => [0, 1, 2].map((slot) => ({ slot: slot as 0 | 1 | 2, status: "dim", label: null, workerId: null, scanned: 0, kept: 0 }));

export type PersistedScene = { played: string[]; opened: string[]; sent?: string[] };

export function initialSceneState(persisted: Partial<PersistedScene> = {}): SceneState {
  return {
    mode: "idle", activeBottles: [], queue: [], current: null, islands: darkIslands(), runId: null, seen: [],
    played: persisted.played ?? [], opened: persisted.opened ?? [], instant: false, replied: [], ripples: [], sent: persisted.sent ?? [],
  };
}

const SEEN_CAP = 500;
const remember = (list: string[], id: string) => (list.includes(id) ? list : [...list, id].slice(-SEEN_CAP));
const atHome = (m: GooseMode) => m === "idle" || m === "listening" || m === "preparing";

/** After a return trip ends (or nothing is left out there), where does the goose rest? */
function settle(s: SceneState): SceneState {
  if (s.queue.length) {
    const [next, ...rest] = s.queue;
    if (next.tripPlayed) return { ...s, mode: "delivering", current: next, queue: rest };
    // The trip counts as played once it starts, so a reload mid-trip never replays it.
    return { ...s, mode: "returning", current: next, queue: rest, played: remember(s.played, next.eventId) };
  }
  return { ...s, mode: s.activeBottles.length ? "away" : "idle", current: null };
}

export function sceneReducer(s: SceneState, input: SceneInput): SceneState {
  const next = step(s, input);
  if (next.mode === s.mode) return next;
  // Replayed history and already-played trips appear in place; live events travel.
  const instant = (input.type === "event" && !!input.replay) || (next.mode === "delivering" && !!next.current?.tripPlayed);
  return next.instant === instant ? next : { ...next, instant };
}

function step(s: SceneState, input: SceneInput): SceneState {
  switch (input.type) {
    case "ui.listening":
      if (input.on && s.mode === "idle") return { ...s, mode: "listening" };
      if (!input.on && s.mode === "listening") return { ...s, mode: "idle" };
      return s;
    case "ui.preparing":
      return atHome(s.mode) ? { ...s, mode: "preparing" } : s;
    case "ui.release_failed":
      return s.mode === "preparing" ? settle(s) : s;
    case "ui.envelope_opened":
      if (s.mode !== "delivering" || !s.current) return s;
      return { ...s, mode: "celebrating", opened: remember(s.opened, s.current.eventId) };
    case "ui.read": {
      const hits = [...(s.current ? [s.current] : []), ...s.queue].filter((a) => a.conversationId === input.conversationId);
      if (!hits.length) return s;
      const opened = hits.reduce((acc, a) => remember(acc, a.eventId), s.opened);
      const queue = s.queue.filter((a) => a.conversationId !== input.conversationId);
      const currentRead = s.current?.conversationId === input.conversationId;
      if (currentRead && (s.mode === "returning" || s.mode === "delivering")) return settle({ ...s, opened, queue, current: null });
      return { ...s, opened, queue };
    }
    case "ripple.done":
      return { ...s, ripples: s.ripples.filter((b) => b !== input.bottleId) };
    case "anim.done": {
      if (input.mode !== s.mode) return s; // a stale clip finished; ignore
      switch (s.mode) {
        case "departing":
          if (s.queue.length) return settle(s);
          // Withdrawn or expired mid-departure: nothing left to carry.
          if (!s.activeBottles.length) return { ...s, mode: s.ripples.length ? "expired" : "idle" };
          return { ...s, mode: "away" };
        case "returning":
          return { ...s, mode: "delivering" };
        case "celebrating":
          return settle({ ...s, current: null });
        case "expired":
          return settle(s);
        default:
          return s;
      }
    }
    case "event":
      return applyEvent(s, input.event, input.replay ?? false);
  }
}

function applyEvent(s0: SceneState, e: GooseEvent, replay: boolean): SceneState {
  if (s0.seen.includes(e.id)) return s0;
  let s: SceneState = { ...s0, seen: remember(s0.seen, e.id) };
  switch (e.type) {
    case "discovery.started":
      return { ...s, runId: e.runId, islands: darkIslands() };
    case "discovery.intermediary.selected":
      return e.runId === s.runId ? setIsland(s, e.payload.slot, { label: e.payload.intermediaryLabel }) : s;
    case "discovery.worker.started":
      return e.runId === s.runId ? setIsland(s, e.payload.slot, { status: "lit", workerId: e.payload.workerId }) : s;
    case "discovery.worker.progress": {
      if (e.runId !== s.runId) return s;
      const i = s.islands.find((x) => x.workerId === e.payload.workerId);
      // `kept` is the worker's current shortlist (it can shrink as the worker re-ranks); people looked at only grow.
      return i ? setIsland(s, i.slot, { scanned: Math.max(i.scanned, e.payload.profilesScanned), kept: e.payload.candidatesFound }) : s;
    }
    case "discovery.worker.completed":
      return e.runId === s.runId ? setIsland(s, e.payload.slot, { status: "done" }) : s;
    case "discovery.worker.failed":
      return e.runId === s.runId ? setIsland(s, e.payload.slot, { status: "failed" }) : s;

    case "bottle.released": {
      if (s.activeBottles.includes(e.bottleId)) return s;
      const next = { ...s, activeBottles: [...s.activeBottles, e.bottleId], sent: remember(s.sent, e.bottleId) };
      if (replay) return atHome(s.mode) ? { ...next, mode: "away" } : next;
      return atHome(s.mode) ? { ...next, mode: "departing" } : next;
    }
    case "bottle.expired":
    case "bottle.withdrawn": {
      if (!s.activeBottles.includes(e.bottleId)) return s;
      const next = { ...s, activeBottles: s.activeBottles.filter((b) => b !== e.bottleId) };
      // Only an unanswered expiry gets the quiet ripple; withdrawal is the sender's own choice.
      const answered = s.replied.includes(e.bottleId);
      const quietRipple = e.type === "bottle.expired" && !replay && !answered;
      const withRipple = quietRipple ? { ...next, ripples: remember(next.ripples, e.bottleId) } : next;
      if (s.mode === "away" && next.activeBottles.length === 0 && s.queue.length === 0) {
        return { ...withRipple, mode: quietRipple ? "expired" : "idle" };
      }
      return withRipple;
    }
    case "reply.received": {
      // The recipient gets this event too (their inbox updates); only the sender's goose flies home.
      if (!s.sent.includes(e.bottleId)) return s;
      const arrival: Arrival = { eventId: e.id, bottleId: e.bottleId, deliveryId: e.payload.deliveryId, conversationId: e.payload.conversationId };
      s = { ...s, replied: remember(s.replied, e.bottleId) };
      if (s.opened.includes(e.id)) return s; // already opened or read: the inbox has it, no animation
      if (s.current?.eventId === e.id || s.queue.some((a) => a.eventId === e.id)) return s;
      // Arrived while the user was away: the trip plays once; after that it waits at the dock.
      const queued = { ...s, queue: [...s.queue, { ...arrival, tripPlayed: s.played.includes(e.id) }] };
      // While preparing, the release in flight departs first; the reply is picked up after.
      if (s.mode === "away" || s.mode === "idle" || s.mode === "listening") return settle(queued);
      return queued; // preparing / departing / returning / delivering / celebrating: picked up when that clip ends
    }
    default:
      return s;
  }
}

function setIsland(s: SceneState, slot: number, patch: Partial<Island>): SceneState {
  return { ...s, islands: s.islands.map((i) => (i.slot === slot ? { ...i, ...patch } : i)) };
}

/** Event types the scene listens to. Everything else is ignored. */
export const SCENE_EVENT_TYPES = [
  "discovery.started", "discovery.intermediary.selected", "discovery.worker.started", "discovery.worker.progress", "discovery.worker.completed", "discovery.worker.failed",
  "bottle.released", "bottle.expired", "bottle.withdrawn", "reply.received",
] as const satisfies GooseEvent["type"][];
