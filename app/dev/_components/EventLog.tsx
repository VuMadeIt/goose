"use client";
import type { GooseEvent } from "@/shared/contracts";

/** Shared debug view of a fixture event stream. Owner: Wajeeh. */
export function EventLog({ events }: { events: GooseEvent[] }) {
  return (
    <ol className="max-h-96 space-y-1 overflow-auto paper-field rounded-xl p-3 font-mono text-xs" aria-label="Event log">
      {events.length === 0 && <li className="text-ui-muted">No events yet.</li>}
      {events.map((e) => (
        <li key={e.id}>
          <span className="text-ui-muted">#{e.seq}</span> {e.type} <span className="text-ui-muted">{JSON.stringify(e.payload)}</span>
        </li>
      ))}
    </ol>
  );
}
