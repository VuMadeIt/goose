import type { Actor, EventStream, GooseEvent, GooseEventType, Id, Unsubscribe } from "@/shared/contracts";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type DiscoveryEvent = Extract<GooseEvent, { type: `discovery.${string}` }>;
export type NewDiscoveryEvent = DistributiveOmit<DiscoveryEvent, "id" | "seq" | "createdAt">;

/** Where discovery publishes its events (an InMemoryEventBus in tests, the run log at runtime). */
export interface DiscoveryEventSink {
  publish(event: NewDiscoveryEvent): GooseEvent;
  /** Drops a finished run's events from memory (they stay in `research_events` when persisted). */
  forget?(runId: Id): void;
}

type Filter = { runId?: Id; bottleId?: Id; types?: GooseEventType[]; afterSeq?: number };
const actorId = (a: Actor) => (a.kind === "profile" ? a.profileId : a.guestId);

/**
 * Process-local, validated discovery event log with replay (`research_events` stand-in until
 * W2's table exists). Every event is parsed against the canonical schema before it is stored.
 */
export class MemoryEventLog implements EventStream, DiscoveryEventSink {
  private history: GooseEvent[] = [];
  private listeners = new Set<{ actor: Actor; filter: Filter; fn: (e: GooseEvent) => void }>();
  private seq = 0;
  constructor(private readonly now: () => Date = () => new Date()) {}

  publish(event: NewDiscoveryEvent): GooseEvent {
    const full = { ...event, id: `evt_${this.seq + 1}`, seq: ++this.seq, createdAt: this.now().toISOString() } as GooseEvent;
    this.history.push(full);
    for (const l of this.listeners) {
      if (!this.matches(full, l.actor, l.filter)) continue;
      try {
        l.fn(full);
      } catch {
        // A broken subscriber never breaks the run.
      }
    }
    return full;
  }

  subscribe(actor: Actor, filter: Filter, onEvent: (e: GooseEvent) => void): Unsubscribe {
    for (const e of this.history) if (this.matches(e, actor, filter)) onEvent(e);
    const entry = { actor, filter: { ...filter, afterSeq: undefined }, fn: onEvent };
    this.listeners.add(entry);
    return () => void this.listeners.delete(entry);
  }

  forget(runId: Id) {
    this.history = this.history.filter((e) => !("runId" in e) || e.runId !== runId);
  }

  all(): GooseEvent[] {
    return [...this.history];
  }

  private matches(e: GooseEvent, actor: Actor, f: Filter) {
    if (!e.scope.includes(actorId(actor))) return false;
    if (f.afterSeq !== undefined && e.seq <= f.afterSeq) return false;
    if (f.types && !f.types.includes(e.type)) return false;
    if (f.runId && (!("runId" in e) || e.runId !== f.runId)) return false;
    if (f.bottleId && (!("bottleId" in e) || e.bottleId !== f.bottleId)) return false;
    return true;
  }
}
