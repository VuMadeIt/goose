import { expect, it } from "vitest";
import { FIXTURE_ACTORS, FIXTURE_NOW, InMemoryEventBus, SCENARIOS } from "@/shared/fixtures";
import { fixtureDiscoveryGraph } from "./fixture-graph";
import { GooseDiscoveryService } from "./service";

it("keeps discovery running while durable candidate IDs are being saved", async () => {
  const actor = FIXTURE_ACTORS.sender;
  const now = () => new Date(FIXTURE_NOW);
  const started = Promise.withResolvers<void>();
  const persist = Promise.withResolvers<void>();
  const svc = new GooseDiscoveryService({
    graph: fixtureDiscoveryGraph(),
    events: new InMemoryEventBus(now),
    now,
    store: {
      create: async () => {},
      appendEvent: async () => {},
      events: async () => [],
      load: async () => null,
      recordProviderRequests: async () => {},
      finish: async (_, result) => {
        started.resolve();
        await persist.promise;
        return { ...result, candidates: result.candidates.map((c) => ({ ...c, candidateRowId: "saved-" + c.candidateRowId })) };
      },
    },
  });
  const { runId } = await svc.search(actor, SCENARIOS.sufficient.input);
  await started.promise;
  const during = await svc.getResults(actor, runId);
  persist.resolve();
  const after = await svc.wait(runId);
  expect(after?.candidates[0]?.candidateRowId).toMatch(/^saved-/);
  expect(during.status).toBe("running");
});
