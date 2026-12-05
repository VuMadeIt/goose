/**
 * Server-side scoped event bus (implements the shared `EventStream`).
 * Every event is validated against the canonical `GooseEvent` schema before
 * it is stored, and subscribers only receive events whose `scope` includes them.
 *
 * Process-local and in-memory for now: fine for `pnpm dev` and tests. The
 * production adapter (Supabase Realtime or a `journey_events`-backed outbox)
 * replaces it behind the same interface.
 *
 * Proposed to move to `shared/` once another lane needs a server bus.
 */
import { GooseEvent, type Actor, type EventStream, type GooseEventType, type Unsubscribe } from "@/shared/contracts";

type Filter = { runId?: string; bottleId?: string; types?: GooseEventType[]; afterSeq?: number };
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type NewEvent = DistributiveOmit<GooseEvent, "id" | "seq" | "createdAt">;
export type Publish = (event: NewEvent) => GooseEvent;

export const actorId = (a: Actor) => (a.kind === "profile" ? a.profileId : a.guestId);

const MAX_HISTORY = 5_000;

export class ScopedEventBus implements EventStream {
  private history: GooseEvent[] = [];
  private listeners = new Set<{ actor: Actor; filter: Filter; fn: (e: GooseEvent) => void }>();
  private seq = 0;

  constructor(private now: () => Date = () => new Date()) {}

  publish: Publish = (event) => {
    const seq = ++this.seq;
    const full = GooseEvent.parse({ ...event, id: `evt_${seq}`, seq, createdAt: this.now().toISOString() });
    this.history.push(full);
    if (this.history.length > MAX_HISTORY) this.history.splice(0, this.history.length - MAX_HISTORY);
    for (const l of this.listeners) {
      if (!matches(full, l.actor, l.filter)) continue;
      try {
        l.fn(full);
      } catch {
        // A broken subscriber must never break the publisher.
      }
    }
    return full;
  };

  subscribe(actor: Actor, filter: Filter, onEvent: (e: GooseEvent) => void): Unsubscribe {
    for (const e of this.history) if (matches(e, actor, filter)) onEvent(e);
    const entry = { actor, filter: { ...filter, afterSeq: undefined }, fn: onEvent };
    this.listeners.add(entry);
    return () => {
      this.listeners.delete(entry);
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
