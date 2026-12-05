/**
 * DEV/TEST ONLY. Runs the real RealBottleService and the deterministic goose chat in the
 * browser against a fixture world. Never import from production code.
 *
 * The fixture DeliveryService reads bottles from the fixture backend, so the repo mirrors
 * every write there. That keeps withdraw/expiry visible to fake redeem and reply.
 */
import type { Actor, DiscoveryGoal } from "@/shared/contracts";
import type { FixtureWorld } from "@/shared/fixtures";
import { resolveExpiry } from "@/server/bottles/expiry";
import { InMemoryBottleRepo, type BottleRecord } from "@/server/bottles/repo";
import { RealBottleService } from "@/server/bottles/service";
import { fallbackTurn } from "@/server/goose-chat/fallback";
import { GooseChatRequest } from "@/server/goose-chat/schema";
import type { ComposeAdapter } from "../adapter";

class MirroredRepo extends InMemoryBottleRepo {
  constructor(private world: FixtureWorld) {
    super();
  }
  private mirror(r: BottleRecord | null) {
    if (r) this.world.backend.bottles.set(r.id, r);
    return r;
  }
  override async insert(r: BottleRecord) {
    return this.mirror(await super.insert(r))!;
  }
  override async transition(id: string, from: BottleRecord["status"], patch: Partial<BottleRecord>) {
    return this.mirror(await super.transition(id, from, patch));
  }
  override async update(id: string, patch: Partial<BottleRecord>) {
    return this.mirror(await super.update(id, patch))!;
  }
}

export function createFixtureBottleService(world: FixtureWorld) {
  return new RealBottleService({
    repo: new MirroredRepo(world),
    discovery: world.discovery,
    delivery: world.delivery,
    events: world.bus,
    now: world.backend.now,
    newId: () => world.backend.id("bottle"),
  });
}

export function createFixtureComposeAdapter(world: FixtureWorld, actor: Actor, opts: { thinkMs?: number } = {}) {
  const bottles = createFixtureBottleService(world);
  const pause = () => new Promise((r) => setTimeout(r, opts.thinkMs ?? 0));
  const adapter: ComposeAdapter = {
    async chat(req) {
      const parsed = GooseChatRequest.parse(req);
      await pause();
      return fallbackTurn(parsed.messages, parsed.clarificationAsked);
    },
    async discover(goal: DiscoveryGoal) {
      const { runId } = await world.discovery.search(actor, goal);
      await new Promise<void>((resolve) => {
        // subscribe() replays history synchronously, so the callback may fire before it returns.
        let done = false;
        let unsub: (() => void) | null = null;
        unsub = world.bus.subscribe(actor, { runId, types: ["discovery.completed", "discovery.cancelled"] }, () => {
          done = true;
          unsub?.();
          resolve();
        });
        if (done) unsub();
      });
      return world.discovery.getResults(actor, runId);
    },
    async release(body) {
      // Mirrors the HTTP route: the expiry choice is resolved at release time.
      const expiresAt = resolveExpiry(body.expiry, world.backend.now());
      return bottles.release(actor, { draft: body.draft, selectedCandidateRowIds: body.selectedCandidateRowIds, expiresAt, idempotencyKey: body.idempotencyKey });
    },
  };
  return { adapter, bottles };
}
