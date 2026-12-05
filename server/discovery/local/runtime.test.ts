import { describe, expect, it } from "vitest";
import { SCENARIOS, FIXTURE_ACTORS } from "@/shared/fixtures";
import { getAuthContext } from "@/server/auth/context";
import { resolveLimits } from "@/server/providers/budget";
import { demoNetworkOn, demoNetworkProvider, getDiscoveryRuntime, liveProviderLimits } from "./runtime";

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

  it("caps live provider requests per run at 20 by default, configurable, never above the hard cap", () => {
    expect(liveProviderLimits({})).toEqual({ providerRequests: 20 });
    expect(liveProviderLimits({ GOOSE_PROVIDER_REQUESTS_PER_RUN: "35" })).toEqual({ providerRequests: 35 });
    expect(liveProviderLimits({ GOOSE_PROVIDER_REQUESTS_PER_RUN: "nope" })).toEqual({ providerRequests: 20 });
    expect(resolveLimits(liveProviderLimits({ GOOSE_PROVIDER_REQUESTS_PER_RUN: "100000" })).providerRequests).toBe(500);
  });

  it("the hosted demo network is opt-in and researched only with the labeled fixture provider", () => {
    expect(demoNetworkOn({})).toBe(false);
    expect(demoNetworkOn({ GOOSE_DEMO_NETWORK: "true" })).toBe(false);
    expect(demoNetworkOn({ GOOSE_DEMO_NETWORK: "1" })).toBe(true);
    const provider = demoNetworkProvider();
    expect(provider.isFixture).toBe(true);
    expect(provider.name).toBe("fixture");
  });
});
