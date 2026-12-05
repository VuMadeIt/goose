import { describe, expect, it } from "vitest";
import type { DeliveryContext } from "@/server/delivery/context";
import { buildProductionBottleRuntime } from "./runtime";

const sender = { kind: "profile" as const, profileId: "p_sender" };
const ctx = (rpc: unknown) =>
  ({ auth: { rpc, bus: { publish: () => {} }, now: () => new Date("2026-12-05T18:00:00.000Z") }, delivery: {} }) as unknown as DeliveryContext;

describe("production bottle runtime", () => {
  it("needs Postgres: in-memory storage gives no runtime (routes answer 503)", () => {
    expect(buildProductionBottleRuntime(ctx(undefined), async () => sender)).toBeNull();
  });

  it("on Postgres, release is checked against the sender's real discovery run, never fixtures", async () => {
    const rpc = async () => ({ data: [], error: null });
    const rt = buildProductionBottleRuntime(ctx(rpc), async () => sender)!;
    expect(rt).not.toBeNull();
    await expect(rt.discovery.search(sender, { goal: "x", audience: { wantedCount: 1, description: "x", tags: [], intent: "meet" } } as never)).rejects.toThrow(/\/api\/discovery/);
    const err = await rt.bottles
      .release(sender, {
        draft: { body: "hi", audienceDescription: "builders", discoveryRunId: "not-a-real-run" },
        selectedCandidateRowIds: ["c1"],
        expiresAt: "2026-12-06T18:00:00.000Z",
        idempotencyKey: "prod-runtime-test-key-1",
      })
      .catch((e) => e);
    expect(err).toMatchObject({ code: "not_found" });
  });
});
