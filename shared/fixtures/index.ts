/**
 * Fixture world for dev routes and tests. NEVER import this from production code.
 *   const world = createFixtureWorld({ scenario: "partial" });
 */
export * from "./graph";
export * from "./scenarios";
export * from "./auth";
export * from "./event-bus";
export * from "./fake-discovery";
export * from "./fake-delivery";
export * from "./fake-provider";

import { InMemoryEventBus } from "./event-bus";
import { FakeDiscoveryService } from "./fake-discovery";
import { FakeBottleService, FakeDeliveryService, FakeGooseBackend, FakeMessagingService } from "./fake-delivery";
import { FakeProviderService } from "./fake-provider";
import { SCENARIOS, type ScenarioName } from "./scenarios";

export function createFixtureWorld(opts: { scenario?: ScenarioName; now?: () => Date; stepDelayMs?: number } = {}) {
  const scenario = SCENARIOS[opts.scenario ?? "sufficient"];
  const bus = new InMemoryEventBus(opts.now);
  const discovery = new FakeDiscoveryService({ bus, failWorkers: scenario.workerFailure, stepDelayMs: opts.stepDelayMs });
  const backend = new FakeGooseBackend({ bus, now: opts.now, discovery });
  const delivery = new FakeDeliveryService(backend);
  const bottles = new FakeBottleService(backend, delivery);
  const messaging = new FakeMessagingService(backend);
  const provider = new FakeProviderService(scenario.workerFailure ? "fail" : "ok");
  return { scenario, bus, discovery, delivery, bottles, messaging, provider, backend };
}
export type FixtureWorld = ReturnType<typeof createFixtureWorld>;
