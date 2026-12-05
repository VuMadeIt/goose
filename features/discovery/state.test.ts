import { describe, expect, it } from "vitest";
import { GooseEvent } from "@/shared/contracts";
import { applyEvent, initialRunView, type DiscoveryEvent } from "./state";

let seq = 0;
const ev = (type: DiscoveryEvent["type"], payload: unknown) =>
  ({ id: `e${seq}`, seq: ++seq, type, payload, runId: "r1", scope: ["u"], createdAt: "2026-12-05T00:00:00.000Z" }) as DiscoveryEvent;

describe("run view reducer", () => {
  it("builds islands from real events and ignores replayed duplicates", () => {
    seq = 0;
    const events = [
      ev("discovery.started", { goal: "weird games" }),
      ev("discovery.local.completed", { strongMatchCount: 1, candidateCount: 2 }),
      ev("discovery.fallback.started", { shortfall: 2 }),
      ev("discovery.intermediary.selected", { slot: 0, intermediaryLabel: "Avery" }),
      ev("discovery.worker.started", { workerId: "w0", slot: 0 }),
      ev("discovery.worker.progress", { workerId: "w0", profilesScanned: 4, candidatesFound: 1, partialNetwork: true }),
      ev("discovery.worker.failed", { workerId: "w0", slot: 0, reason: "inaccessible" }),
      ev("discovery.budget.exhausted", { limit: "deadline" }),
      ev("discovery.completed", { strongMatchCount: 1, source: "hybrid" }),
    ];
    let s = initialRunView();
    for (const e of [...events, ...events]) s = applyEvent(s, e);
    expect(s.phase).toBe("completed");
    expect(s.islands).toHaveLength(1);
    expect(s.islands[0]).toMatchObject({ phase: "failed", profilesScanned: 4, partialNetwork: true, failReason: "inaccessible" });
    for (const e of events) expect(() => GooseEvent.parse(e)).not.toThrow();
    expect(s.budgetLimits).toEqual(["deadline"]);
    expect(s.log.map((l) => l.seq)).toEqual([...new Set(s.log.map((l) => l.seq))]);
  });
});
