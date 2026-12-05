import { describe, expect, it } from "vitest";
import type { Candidate } from "@/shared/contracts";
import { CENTER, foundInterests, layoutIslands, propFor } from "./layout";

const me = { id: "me", displayName: "Me", interests: ["indie games"] };
const friends = [
  { id: "a", displayName: "Ada", interests: ["game design"] },
  { id: "b", displayName: "Bo", interests: [] },
];
const cand = (id: string, via: string | null, evidence = true): Candidate =>
  ({
    candidateRowId: id,
    ref: { kind: "external", platform: "instagram", externalId: `x_${id}` },
    displayLabel: "Someone into indie games",
    paths: [{ intermediary: via ? { kind: "profile", profileId: via } : { kind: "external", platform: "instagram", externalId: "m" }, edgeKind: via ? "friendship" : "observed_mutual", verified: true }],
    evidence: evidence ? [{ sourceType: "profile_interests", sourceRef: "x", excerptOrSummary: "Shared interest: indie games", observedAt: "2026-12-05T00:00:00Z" }] : [],
    relevance: 0.8, routeStrength: 1, confidence: 0.8, isStrong: evidence, missingSignals: [],
    explanation: "Shares your interest in indie games; connected through Ada.", deliveryChannel: "forwarded",
  }) as Candidate;

describe("friend islands layout", () => {
  it("puts you in the middle with a built bridge to each friend", () => {
    const { islands, bridges } = layoutIslands(me, friends, []);
    expect(islands[0]).toMatchObject({ kind: "me", x: CENTER.x, y: CENTER.y });
    expect(islands.filter((i) => i.kind === "friend")).toHaveLength(2);
    expect(bridges.map((b) => b.kind)).toEqual(["built", "built"]);
  });

  it("friends sit behind you, never overlapping you", () => {
    const { islands } = layoutIslands(me, friends, []);
    for (const f of islands.filter((i) => i.kind === "friend")) {
      expect(f.y).toBeLessThan(CENTER.y);
      expect(Math.hypot(f.x - CENTER.x, f.y - CENTER.y)).toBeGreaterThan(islands[0].r + f.r);
    }
  });

  it("found people hang off the friend they're reached through, on a rope (not a bridge)", () => {
    const { islands, bridges } = layoutIslands(me, friends, [cand("c1", "a"), cand("c2", null, false)]);
    const c1 = islands.find((i) => i.key === "c:c1")!;
    expect(c1).toMatchObject({ kind: "found", via: "p:a", strong: true, label: "Someone into indie games" });
    expect(bridges.find((b) => b.to === "c:c1")).toMatchObject({ from: "p:a", kind: "possible" });
    expect(bridges.find((b) => b.to === "c:c2")).toMatchObject({ from: "p:me", kind: "possible" });
    expect(islands.find((i) => i.key === "c:c2")!.strong).toBe(false);
  });

  it("shows only interests backed by evidence for found people", () => {
    expect(foundInterests(cand("c", "a"))).toEqual(["indie games"]);
  });

  it("maps interests to props, with a banner for anything else", () => {
    expect(propFor("bowling")).toBe("bowling");
    expect(propFor("indie games")).toBe("games");
    expect(propFor("film photography")).toBe("art");
    expect(propFor("birdwatching")).toBe("banner");
  });
});
