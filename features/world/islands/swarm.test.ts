import { describe, expect, it } from "vitest";
import { swarmTag } from "./swarm";

describe("swarm tags", () => {
  it("speaks in plain words, never counts of profiles looked at", () => {
    expect(swarmTag({ status: "lit", label: "James H", kept: 0 })).toBe("Exploring James H's island…");
    expect(swarmTag({ status: "lit", label: "@finn.k", kept: 0 })).toBe("Exploring @finn.k's friends…");
    expect(swarmTag({ status: "done", label: "James H", kept: 2 })).toBe("Found 2 here");
    expect(swarmTag({ status: "done", label: "James H", kept: 0 })).toBe("No one here this time");
    expect(swarmTag({ status: "failed", label: "James H", kept: 0 })).toBe("Couldn't get in here");
  });
});
