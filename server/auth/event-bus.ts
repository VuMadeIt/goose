/**
 * Server-side scoped event bus (implements the shared `EventStream`).
 * Every event is validated against the canonical `GooseEvent` schema before
 * it is stored, and subscribers only receive events whose `scope` includes them.
 *
 * Each server process keeps its own history (for SSE replay) and listeners. With an
 * `EventRelay` (Supabase Realtime, see ./realtime.ts) events also reach the other instances:
 * local publishes are relayed to every scope member's topic, and an instance joins the topics
 * of the people it is streaming to. Remote events are validated, de-duplicated by id and given
 * a local `seq`, so seq is monotonic per instance; the event `id` (a UUID) is the stable key.
 *
 * Proposed to move to `shared/` once another lane needs a server bus.
 */
import { GooseEvent, type Actor, type EventStream, type GooseEventType, type Unsubscribe } from "@/shared/contracts";
import type { EventRelay, RelayMessage } from "./realtime";

/**
 * `afterId` (an event id from SSE Last-Event-ID) replays only what came after it; if this instance
 * never saw that id (e.g. the reconnect landed on another instance) nothing is replayed and the
 * client refetches. Without `afterSeq`/`afterId`, the whole matching history is replayed.
 */
type Filter = { runId?: string; bottleId?: string; types?: GooseEventType[]; afterSeq?: number; afterId?: string };
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type NewEvent = DistributiveOmit<GooseEvent, "id" | "seq" | "createdAt">;
export type Publish = (event: NewEvent) => GooseEvent;

export const actorId = (a: Actor) => (a.kind === "profile" ? a.profileId : a.guestId);

const MAX_HISTORY = 5_000;

/** Relay publishes still in flight, across buses. Route handlers flush them with `after()`. */
const inFlight = new Set<Promise<unknown>>();
export const relaysPending = () => inFlight.size > 0;
export async function flushRelays(): Promise<void> {
  while (inFlight.size) await Promise.allSettled([...inFlight]);
}

export class ScopedEventBus implements EventStream {
  private history: GooseEvent[] = [];
  private listeners = new Set<{ actor: Actor; filter: Filter; fn: (e: GooseEvent) => void }>();
  private seq = 0;
  private ids = new Set<string>();
  /** Identifies this process in relayed messages, so it ignores its own broadcasts. */
  readonly instanceId = crypto.randomUUID();

  constructor(
    private now: () => Date = () => new Date(),
    private relay: EventRelay | null = null,
    private log: (msg: string, err?: unknown) => void = (m, e) => console.warn(`[events] ${m}`, e ?? ""),
  ) {
    relay?.onMessage((m) => this.receive(m));
  }

  publish: Publish = (event) => {
    const full = GooseEvent.parse({ ...event, id: crypto.randomUUID(), seq: ++this.seq, createdAt: this.now().toISOString() });
    this.store(full);
    if (this.relay) {
      // Fire and forget: the publisher never waits on the network. Clients also refetch periodically.
      const p = this.relay
        .publish(full.scope, { origin: this.instanceId, event: full })
        .catch((e) => this.log(`relay publish failed for ${full.type}`, e))
        .finally(() => inFlight.delete(p));
      inFlight.add(p);
    }
    return full;
  };

  /** An event published by another instance. */
  private receive(m: RelayMessage) {
    if (m.origin === this.instanceId) return;
    const parsed = GooseEvent.safeParse({ ...m.event, seq: this.seq + 1 });
    if (!parsed.success) return this.log("dropped a malformed relayed event", parsed.error);
    if (this.ids.has(parsed.data.id)) return; // one message per scope member: the same event can arrive twice
    this.seq++;
    this.store(parsed.data);
  }

  private store(full: GooseEvent) {
    this.history.push(full);
    this.ids.add(full.id);
    if (this.history.length > MAX_HISTORY) {
      for (const old of this.history.splice(0, this.history.length - MAX_HISTORY)) this.ids.delete(old.id);
    }
    for (const l of this.listeners) {
      if (!matches(full, l.actor, l.filter)) continue;
      try {
        l.fn(full);
      } catch {
        // A broken subscriber must never break the publisher.
      }
    }
  }

  subscribe(actor: Actor, filter: Filter, onEvent: (e: GooseEvent) => void): Unsubscribe {
    let replay = this.history;
    if (filter.afterId !== undefined) {
      const at = this.history.findIndex((e) => e.id === filter.afterId);
      replay = at === -1 ? [] : this.history.slice(at + 1);
    }
    for (const e of replay) if (matches(e, actor, filter)) onEvent(e);
    const entry = { actor, filter: { ...filter, afterSeq: undefined, afterId: undefined }, fn: onEvent };
    this.listeners.add(entry);
    const leave = this.relay?.join(actorId(actor));
    return () => {
      this.listeners.delete(entry);
      leave?.();
    };
  }

  /** Test helper. */
  all(): GooseEvent[] {
    return [...this.history];
  }
}

function matches(e: GooseEvent, actor: Actor, f: Filter): boolean {
  if (!e.scope.includes(actorId(actor))) return false;
  if (f.afterSeq !== undefined && e.seq <= f.afterSeq) return false;
  if (f.types && !f.types.includes(e.type)) return false;
  if (f.runId && (!("runId" in e) || e.runId !== f.runId)) return false;
  if (f.bottleId && (!("bottleId" in e) || e.bottleId !== f.bottleId)) return false;
  return true;
}
