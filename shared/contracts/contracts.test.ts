import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EVENT_TYPES } from "./events";

describe("canonical events", () => {
  it("are unique", () => {
    expect(new Set(EVENT_TYPES).size).toBe(EVENT_TYPES.length);
  });

  it("match the list in AGENTS.md exactly", () => {
    const agents = readFileSync(join(__dirname, "..", "..", "AGENTS.md"), "utf8");
    const section = agents.split("## Canonical events")[1].split("\n## ")[0];
    const documented = [...section.matchAll(/`([a-z]+(?:\.[a-z_]+)+)`/g)].map((m) => m[1]);
    expect([...new Set(documented)].sort()).toEqual([...EVENT_TYPES].sort());
  });
});
