/**
 * DEV/TEST wiring for the bottle routes: the real RealBottleService on top of J1's sessions and
 * J2's real DeliveryService (in-memory), with the labeled fixture DiscoveryService standing in
 * until L1/L2 ship. Never used in production (runtime.ts refuses).
 *
 * Storage follows J1/J2: on Postgres, bottles live in the `bottles` table that delivery also reads
 * (PgBottleRepo); in memory, they are mirrored into J2's dev BottleReader. Either way delivery
 * sees the same status and expiry.
 */
import type { Actor, Bottle, DiscoveryGoal, DiscoveryResult } from "@/shared/contracts";
import type { DeliveryContext } from "@/server/delivery/context";
import type { BottleHttpDeps } from "./http";
import { PgBottleRepo } from "./pg-repo";
import { InMemoryBottleRepo, type BottleRecord, type BottleRepo } from "./repo";
import { RealBottleService } from "./service";

const toBottle = (r: BottleRecord): Bottle => ({
  id: r.id, senderId: r.senderId, body: r.body, audienceDescription: r.audienceDescription, discoveryRunId: r.discoveryRunId,
  createdAt: r.createdAt, releasedAt: r.releasedAt, expiresAt: r.expiresAt, withdrawnAt: r.withdrawnAt, status: r.status,
});

class MirroredRepo extends InMemoryBottleRepo {
  constructor(private reader: NonNullable<DeliveryContext["devBottles"]>) {
    super();
  }
  private mirror<T extends BottleRecord | null>(r: T): T {
    if (r) this.reader.put(toBottle(r));
    return r;
  }
  override async insert(r: BottleRecord) {
    return this.mirror(await super.insert(r));
  }
  override async transition(id: string, from: BottleRecord["status"], patch: Partial<BottleRecord>) {
    return this.mirror(await super.transition(id, from, patch));
  }
  override async update(id: string, patch: Partial<BottleRecord>) {
    return this.mirror(await super.update(id, patch));
  }
}

export type DevDiscovery = {
  search(actor: Actor, input: DiscoveryGoal): Promise<{ runId: string }>;
  getResults(actor: Actor, runId: string): Promise<DiscoveryResult>;
};

export type DevBottleRuntime = BottleHttpDeps & { bottles: RealBottleService; discovery: DevDiscovery };

/** Builds the runtime over a delivery context. `resolveActor` comes from J1's session cookies. */
export async function buildDevBottleRuntime(ctx: DeliveryContext, resolveActor: BottleHttpDeps["resolveActor"]): Promise<DevBottleRuntime> {
  const fx = await import("@/shared/fixtures");
  // Discovery events go onto the same scoped bus as everything else.
  const bus = { publish: ctx.auth.bus.publish } as unknown as InstanceType<typeof fx.InMemoryEventBus>;
  const fake = new fx.FakeDiscoveryService({ bus });
  // Release re-validates the sender's selection against the run it came from: L1/L2's real
  // discovery (/api/discovery) when it owns the run, else the labeled fixture stand-in.
  const { runtimeForRun } = await import("@/server/discovery/local/runtime");
  const discovery: DevDiscovery = {
    search: (actor, input) => fake.search(actor, input),
    async getResults(actor, runId) {
      const real = await runtimeForRun(actor, runId);
      return real ? real.service.getResults(actor, runId) : fake.getResults(actor, runId);
    },
  };
  const repo: BottleRepo = ctx.auth.rpc ? new PgBottleRepo(ctx.auth.rpc) : new MirroredRepo(ctx.devBottles!);
  const bottles = new RealBottleService({
    repo,
    discovery,
    delivery: ctx.delivery,
    events: { publish: ctx.auth.bus.publish },
    now: ctx.auth.now,
  });
  return { resolveActor, bottles, discovery, now: ctx.auth.now };
}
