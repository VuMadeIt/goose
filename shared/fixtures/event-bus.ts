/** In-memory EventStream used by every fake service and by dev routes. */
import type { Actor, EventStream, GooseEvent, GooseEventType, Unsubscribe } from "../contracts";

type Filter = { runId?: string; bottleId?: string; types?: GooseEventType[]; afterSeq?: number };
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type NewEvent = DistributiveOmit<GooseEvent, "id" | "seq" | "createdAt">;

const actorId = (a: Actor) => (a.kind === "profile" ? a.profileId : a.guestId);

export class InMemoryEventBus implements EventStream {
  private history: GooseEvent[] = [];
  private listeners = new Set<{ actor: Actor; filter: Filter; fn: (e: GooseEvent) => void }>();
  private seq = 0;
  constructor(private now: () => Date = () => new Date()) {}

  publish(event: NewEvent): GooseEvent {
    const full = { ...event, id: `evt_${this.seq + 1}`, seq: ++this.seq, createdAt: this.now().toISOString() } as GooseEvent;
    this.history.push(full);
    for (const l of this.listeners) if (this.matches(full, l.actor, l.filter)) l.fn(full);
    return full;
  }

  subscribe(actor: Actor, filter: Filter, onEvent: (e: GooseEvent) => void): Unsubscribe {
    for (const e of this.history) if (this.matches(e, actor, filter)) onEvent(e);
    const entry = { actor, filter: { ...filter, afterSeq: undefined }, fn: onEvent };
    this.listeners.add(entry);
    return () => this.listeners.delete(entry);
  }

  all(): GooseEvent[] {
    return [...this.history];
  }

  private matches(e: GooseEvent, actor: Actor, f: Filter): boolean {
    if (!e.scope.includes(actorId(actor))) return false;
    if (f.afterSeq !== undefined && e.seq <= f.afterSeq) return false;
    if (f.types && !f.types.includes(e.type)) return false;
    if (f.runId && (!("runId" in e) || e.runId !== f.runId)) return false;
    if (f.bottleId && (!("bottleId" in e) || e.bottleId !== f.bottleId)) return false;
    return true;
  }
}
