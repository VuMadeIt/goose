import { describe, expect, it } from "vitest";
import { SCENARIOS, FIXTURE_ACTORS } from "@/shared/fixtures";
import { getAuthContext } from "@/server/auth/context";
import { getDiscoveryRuntime } from "./runtime";

describe("discovery runtime", () => {
  it("copies discovery events onto J1's scoped bus for the world scene", async () => {
    const ctx = await getAuthContext();
    const seen: string[] = [];
    const unsub = ctx.bus.subscribe(FIXTURE_ACTORS.sender, { types: ["discovery.started", "discovery.completed"] }, (e) => seen.push(e.type));
    const { service } = getDiscoveryRuntime("shared");
    const { runId } = await service.search(FIXTURE_ACTORS.sender, SCENARIOS.sufficient.input);
    await service.wait(runId);
    await new Promise((r) => setTimeout(r, 20));
    unsub();
    expect(seen).toEqual(expect.arrayContaining(["discovery.started", "discovery.completed"]));
  });
});
