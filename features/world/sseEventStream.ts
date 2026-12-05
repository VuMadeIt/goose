"use client";
/**
 * EventStream over J2's scoped SSE endpoint (/api/deliveries/events). The server filters by the
 * session's scope; this applies the caller's type/bottle/run filter client-side.
 *
 * A fresh connection replays scoped history asynchronously. The scene controller treats events
 * older than its grace window as history, and dedupes by event id, so old arrivals never replay.
 */
import type { Actor, EventStream, GooseEvent } from "@/shared/contracts";

export function createSseEventStream(url = "/api/deliveries/events"): EventStream {
  return {
    subscribe(_actor: Actor, filter, onEvent) {
      if (typeof EventSource === "undefined") return () => {};
      const es = new EventSource(url);
      const seen = new Set<string>();
      es.addEventListener("goose", (m) => {
        let e: GooseEvent;
        try {
          e = JSON.parse((m as MessageEvent).data) as GooseEvent;
        } catch {
          return;
        }
        if (seen.has(e.id)) return;
        seen.add(e.id);
        if (filter.types && !filter.types.includes(e.type)) return;
        if (filter.afterSeq !== undefined && e.seq <= filter.afterSeq) return;
        if (filter.bottleId && (!("bottleId" in e) || e.bottleId !== filter.bottleId)) return;
        if (filter.runId && (!("runId" in e) || e.runId !== filter.runId)) return;
        onEvent(e);
      });
      return () => es.close();
    },
  };
}
