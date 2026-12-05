"use client";
import type { RouteStatus } from "@/server/delivery/service";

const LABEL: Record<RouteStatus["status"], (via: string | null) => string> = {
  pending_forward: (v) => `Waiting on ${v ?? "a friend"}`,
  link_issued: (v) => `${v ?? "A friend"} passed it on`,
  sent: () => "Delivered",
  opened: () => "Opened",
  replied: () => "Replied",
  passed: () => "Passed",
  declined: (v) => `${v ?? "A friend"} didn't pass it on`,
  expired: () => "Expired",
};

/** Sender's view of where the bottle went. Never shows who a recipient is until they reply. */
export function RouteStatusList({ routes }: { routes: RouteStatus[] }) {
  if (routes.length === 0) return <p className="text-sm text-ui-muted">No routes yet.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {routes.map((r, i) => (
        <li key={r.deliveryId} className="flex items-center gap-2">
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${r.status === "replied" ? "bg-moss-accent" : r.status === "declined" || r.status === "expired" || r.status === "passed" ? "bg-ui-muted/40" : "bg-sunset-apricot"}`} />
          <span className="text-ui-muted">Route {i + 1} · {r.channel === "in_app" ? "in Goose" : `via ${r.via ?? "a friend"}`}</span>
          <span className="ml-auto font-medium">{LABEL[r.status](r.via)}</span>
        </li>
      ))}
    </ul>
  );
}
