import { describe, expect, it } from "vitest";
import { createFixtureWorld, FIXTURE_ACTORS } from "@/shared/fixtures";
import { createFixtureComposeAdapter } from "./dev/fixtureAdapter";
import { composeReducer, initialComposeState, releaseBlocker, type ComposeState } from "./flow";

/** Interest is clear but the intent isn't, so Goose asks its one question. */
const GOAL = "Everyone around me is chasing internships. Anyone else into building weird things?";

/** Runs the same sequence useComposeFlow runs, without React. */
async function runFlow() {
  const world = createFixtureWorld({ scenario: "sufficient" });
  const actor = FIXTURE_ACTORS.sender;
  const { adapter, bottles } = createFixtureComposeAdapter(world, actor);
  let s: ComposeState = initialComposeState;
  const say = async (text: string) => {
    const before = s;
    s = composeReducer(s, { type: "user_said", text });
    const turn = await adapter.chat({ messages: s.transcript, clarificationAsked: before.clarificationAsked });
    s = composeReducer(s, { type: "goose_replied", turn });
    if (s.phase === "searching") s = composeReducer(s, { type: "discovered", result: await adapter.discover(s.goal!) });
  };
  return { world, actor, adapter, bottles, get: () => s, set: (n: ComposeState) => (s = n), say };
}

describe("compose flow on fixtures", () => {
  it("chat → one question → release card → release → real fake reply", async () => {
    const f = await runFlow();
    await f.say(GOAL);
    expect(f.get().phase).toBe("clarifying");
    expect(releaseBlocker(f.get())).toBe("Not ready yet");
    await f.say("Someone who understands");
    const s = f.get();
    expect(s.phase).toBe("review");
    expect(s.body).toContain("building weird things");
    expect(s.selected.length).toBeGreaterThan(0);
    expect(releaseBlocker(s)).toBeNull();

    const { bottleId } = await f.adapter.release({
      draft: { body: s.body, audienceDescription: s.audienceDescription, discoveryRunId: s.result!.runId },
      selectedCandidateRowIds: s.selected, expiry: s.expiry, idempotencyKey: "flow-key-1",
    });
    const delivery = [...f.world.backend.deliveries.values()].find((d) => d.bottleId === bottleId && d.channel === "in_app")!;
    await f.world.delivery.reply({ kind: "profile", profileId: delivery.recipientProfileId! }, delivery.id, "Same!", "n1");
    const types = f.world.bus.all().filter((e) => "bottleId" in e && e.bottleId === bottleId).map((e) => e.type);
    expect(types[0]).toBe("bottle.released");
    expect(types).toContain("reply.received");
  });

  it("withdrawing through the real service blocks fake first replies", async () => {
    const f = await runFlow();
    await f.say(GOAL);
    await f.say("Someone who understands");
    const s = f.get();
    const { bottleId } = await f.adapter.release({
      draft: { body: s.body, audienceDescription: s.audienceDescription, discoveryRunId: s.result!.runId },
      selectedCandidateRowIds: s.selected, expiry: s.expiry, idempotencyKey: "flow-key-2",
    });
    await f.bottles.withdraw(f.actor, bottleId);
    const delivery = [...f.world.backend.deliveries.values()].find((d) => d.bottleId === bottleId && d.channel === "in_app")!;
    await expect(f.world.delivery.reply({ kind: "profile", profileId: delivery.recipientProfileId! }, delivery.id, "hi", "n2")).rejects.toThrow(/withdrawn/);
  });

  it("empty discovery shows an honest empty state and cannot release", async () => {
    const world = createFixtureWorld({ scenario: "empty" });
    const { adapter } = createFixtureComposeAdapter(world, FIXTURE_ACTORS.loner);
    let s = composeReducer(initialComposeState, { type: "user_said", text: "Find another poet" });
    s = composeReducer(s, { type: "goose_replied", turn: await adapter.chat({ messages: s.transcript, clarificationAsked: true }) });
    s = composeReducer(s, { type: "discovered", result: await adapter.discover(s.goal!) });
    expect(s.result!.candidates).toHaveLength(0);
    expect(releaseBlocker(s)).toBe("No one in reach yet");
  });
});

describe("composeReducer", () => {
  it("rephrasing starts a fresh conversation and discovery sees only the draft", async () => {
    const f = await runFlow();
    await f.say("Talk to someone into poetry");
    await f.say("Someone who understands");
    expect(f.get().goal?.goal).toBe(f.get().body);
    f.set(composeReducer(f.get(), { type: "back_to_chat" }));
    expect(f.get().transcript).toEqual([]);
    await f.say(GOAL);
    expect(f.get().phase).toBe("clarifying");
    await f.say("Someone to build with");
    expect(f.get().body).toContain("building weird things");
    expect(f.get().goal?.audience.intent).toBe("build_with");
  });

  it("candidates without evidence cannot be selected (release would refuse them)", () => {
    let s: ComposeState = {
      ...initialComposeState,
      phase: "review",
      result: { runId: "r", status: "completed", source: "hybrid", candidates: [{ candidateRowId: "weak", evidence: [] }] as never, strongMatchCount: 0, fallbackUsed: true, limitations: [], usage: { providerRequests: 0, modelCalls: 0, workers: 0, elapsedMs: 0 } },
    };
    s = composeReducer(s, { type: "toggle_candidate", id: "weak" });
    expect(s.selected).toEqual([]);
  });

  it("caps the selection at five and ignores unknown ids", () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    let s: ComposeState = {
      ...initialComposeState, phase: "review", selected: [],
      result: { runId: "r", status: "completed", source: "local", candidates: ids.map((id) => ({ candidateRowId: id, evidence: [{}] }) as never), strongMatchCount: 0, fallbackUsed: false, limitations: [], usage: { providerRequests: 0, modelCalls: 0, workers: 0, elapsedMs: 0 } },
    };
    for (const id of [...ids, "zzz"]) s = composeReducer(s, { type: "toggle_candidate", id });
    expect(s.selected).toEqual(["a", "b", "c", "d", "e"]);
    s = composeReducer(s, { type: "toggle_candidate", id: "a" });
    expect(s.selected).toEqual(["b", "c", "d", "e"]);
  });
});
