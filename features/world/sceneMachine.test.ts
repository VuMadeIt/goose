import { describe, expect, it } from "vitest";
import type { GooseEvent } from "@/shared/contracts";
import { initialSceneState, sceneReducer, type SceneInput, type SceneState } from "./sceneMachine";

let seq = 0;
const at = "2026-12-05T18:00:00.000Z";
const ev = (e: Record<string, unknown>) => ({ id: `e${++seq}`, seq, createdAt: at, scope: ["me"], ...e }) as unknown as GooseEvent;
const released = (bottleId = "b1") => ev({ type: "bottle.released", bottleId, payload: { expiresAt: at, deliveryCount: 1 } });
const reply = (bottleId = "b1", n = 1) => ev({ type: "reply.received", bottleId, payload: { deliveryId: `d${n}`, conversationId: `c${n}` } });
const expired = (bottleId = "b1") => ev({ type: "bottle.expired", bottleId, payload: {} });

const run = (inputs: SceneInput[], s: SceneState = initialSceneState()) => inputs.reduce(sceneReducer, s);
const live = (event: GooseEvent): SceneInput => ({ type: "event", event });
const done = (mode: SceneState["mode"]): SceneInput => ({ type: "anim.done", mode });

describe("scene machine", () => {
  it("golden path: listen → prepare → depart → away → return → deliver → celebrate → idle", () => {
    let s = run([{ type: "ui.listening", on: true }]);
    expect(s.mode).toBe("listening");
    s = run([{ type: "ui.preparing" }], s);
    expect(s.mode).toBe("preparing");
    const r = released();
    s = run([live(r)], s);
    expect(s.mode).toBe("departing");
    s = run([done("departing")], s);
    expect(s.mode).toBe("away");
    s = run([live(reply())], s);
    expect(s.mode).toBe("returning");
    expect(s.current?.conversationId).toBe("c1");
    s = run([done("returning")], s);
    expect(s.mode).toBe("delivering");
    s = run([{ type: "ui.envelope_opened" }], s);
    expect(s.mode).toBe("celebrating");
    s = run([done("celebrating")], s);
    // the bottle is still active, so goose heads back out
    expect(s.mode).toBe("away");
  });

  it("only real events move the goose: research completion never triggers a return", () => {
    let s = run([live(released()), done("departing")]);
    s = run([live(ev({ type: "discovery.started", runId: "r1", payload: { goal: "g" } })), live(ev({ type: "discovery.worker.completed", runId: "r1", payload: { workerId: "w", slot: 1, candidatesFound: 2 } }))], s);
    expect(s.mode).toBe("away");
    expect(s.islands[1].status).toBe("done");
    s = run([live(ev({ type: "delivery.sent", bottleId: "b1", payload: { deliveryId: "d1", channel: "in_app" } }))], s);
    expect(s.mode).toBe("away");
  });

  it("dedupes events by id on reconnect", () => {
    const r = reply();
    let s = run([live(released()), done("departing"), live(r)]);
    s = run([done("returning"), { type: "ui.envelope_opened" }, done("celebrating"), live(r)], s);
    expect(s.mode).toBe("away");
    expect(s.queue).toHaveLength(0);
  });

  it("queues multiple replies and plays each once", () => {
    let s = run([live(released()), done("departing"), live(reply("b1", 1)), live(reply("b1", 2))]);
    expect(s.mode).toBe("returning");
    expect(s.queue).toHaveLength(1);
    s = run([done("returning"), { type: "ui.envelope_opened" }, done("celebrating")], s);
    expect(s.mode).toBe("returning");
    expect(s.current?.conversationId).toBe("c2");
  });

  it("a reply during departure waits for the departure clip to end", () => {
    let s = run([live(released()), live(reply())]);
    expect(s.mode).toBe("departing");
    s = run([done("departing")], s);
    expect(s.mode).toBe("returning");
  });

  it("after reload, replayed active bottles rest away and already-opened replies never replay", () => {
    const r = released();
    const rep = reply();
    const s = run([{ type: "event", event: r, replay: true }, { type: "event", event: rep, replay: true }], initialSceneState({ opened: [rep.id] }));
    expect(s.mode).toBe("away");
    expect(s.queue).toHaveLength(0);
    expect(s.current).toBeNull();
  });

  it("a reply that arrived while the user was away plays once on return", () => {
    const s = run([{ type: "event", event: released(), replay: true }, { type: "event", event: reply(), replay: true }]);
    expect(s.mode).toBe("returning");
  });

  it("unanswered expiry is a quiet ripple, then home", () => {
    let s = run([live(released()), done("departing"), live(expired())]);
    expect(s.mode).toBe("expired");
    expect(s.ripples).toEqual(["b1"]);
    s = run([done("expired")], s);
    expect(s.mode).toBe("idle");
  });

  it("answered or withdrawn bottles go home without a ripple", () => {
    let s = run([live(released()), done("departing"), live(reply()), done("returning"), { type: "ui.envelope_opened" }, done("celebrating"), live(expired())]);
    expect(s.ripples).toEqual([]);
    expect(s.mode).toBe("idle");
    s = run([live(released("b2")), done("departing"), live(ev({ type: "bottle.withdrawn", bottleId: "b2", payload: {} }))], s);
    expect(s.mode).toBe("idle");
    expect(s.ripples).toEqual([]);
  });

  it("ignores stale animation completions and failed releases return home", () => {
    let s = run([{ type: "ui.preparing" }, done("departing")]);
    expect(s.mode).toBe("preparing");
    s = run([{ type: "ui.release_failed" }], s);
    expect(s.mode).toBe("idle");
  });

  it("islands reset on a new run and only light for the current run", () => {
    let s = run([live(ev({ type: "discovery.started", runId: "r1", payload: { goal: "g" } })), live(ev({ type: "discovery.worker.started", runId: "r1", payload: { workerId: "w", slot: 0 } }))]);
    expect(s.islands[0].status).toBe("lit");
    s = run([live(ev({ type: "discovery.started", runId: "r2", payload: { goal: "g" } })), live(ev({ type: "discovery.worker.started", runId: "r1", payload: { workerId: "w", slot: 2 } }))], s);
    expect(s.islands.every((i) => i.status === "dim")).toBe(true);
  });

  // ── regressions from review ──
  it("withdrawal during departure sends the goose home, not to an empty horizon", () => {
    const s = run([live(released()), live(ev({ type: "bottle.withdrawn", bottleId: "b1", payload: {} })), done("departing")]);
    expect(s.mode).toBe("idle");
  });

  it("unanswered expiry during departure ends in the quiet ripple", () => {
    let s = run([live(released()), live(expired()), done("departing")]);
    expect(s.mode).toBe("expired");
    s = run([done("expired")], s);
    expect(s.mode).toBe("idle");
  });

  it("replayed history changes mode instantly; live events travel", () => {
    const replayed = run([{ type: "event", event: released(), replay: true }]);
    expect(replayed).toMatchObject({ mode: "away", instant: true });
    const live1 = run([live(released())]);
    expect(live1).toMatchObject({ mode: "departing", instant: false });
  });

  it("a trip that already played rests at the dock with the envelope after reload", () => {
    const r = released();
    const rep = reply();
    const s = run([{ type: "event", event: r, replay: true }, { type: "event", event: rep, replay: true }], initialSceneState({ played: [rep.id] }));
    expect(s).toMatchObject({ mode: "delivering", instant: true });
  });

  it("the trip is recorded as played as soon as it starts", () => {
    const rep = reply();
    const s = run([live(released()), done("departing"), live(rep)]);
    expect(s.mode).toBe("returning");
    expect(s.played).toContain(rep.id);
  });

  it("reading the conversation in the inbox stops the goose offering it, now and after reload", () => {
    const rep = reply();
    let s = run([live(released()), done("departing"), live(rep), done("returning")]);
    expect(s.mode).toBe("delivering");
    s = run([{ type: "ui.read", conversationId: "c1" }], s);
    expect(s.mode).toBe("away");
    expect(s.opened).toContain(rep.id);
    const reloaded = run([{ type: "event", event: released(), replay: true }, { type: "event", event: rep, replay: true }], initialSceneState({ opened: s.opened, played: s.played }));
    expect(reloaded.current).toBeNull();
  });

  // b0 went out earlier (before this page's history), so its reply belongs to this goose.
  const sentB0 = () => ({ ...initialSceneState(), sent: ["b0"] });

  it("a reply during release waits; the new bottle still departs first", () => {
    let s = run([{ type: "ui.preparing" }, live(reply("b0"))], sentB0());
    expect(s.mode).toBe("preparing");
    s = run([live(released("b1"))], s);
    expect(s.mode).toBe("departing");
    s = run([done("departing")], s);
    expect(s.mode).toBe("returning");
  });

  it("a failed release still picks up a reply that queued meanwhile", () => {
    const s = run([{ type: "ui.preparing" }, live(reply("b0")), { type: "ui.release_failed" }], sentB0());
    expect(s.mode).toBe("returning");
  });

  it("the recipient's goose stays put: replies only come home for bottles this actor sent", () => {
    const s = run([live(reply("someone-elses-bottle"))]);
    expect(s.mode).toBe("idle");
    expect(s.queue).toEqual([]);
    expect(s.current).toBeNull();
  });
});

describe("swarm counts on the islands", () => {
  const ev = (type: string, payload: object, id: string, seq: number) =>
    ({ type: "event", event: { id, type, seq, createdAt: new Date().toISOString(), scope: [], runId: "run1", payload } }) as unknown as SceneInput;
  it("tracks people looked at and the worker's shortlist from its own progress events", () => {
    let s = initialSceneState();
    s = sceneReducer(s, ev("discovery.started", { goal: "x" }, "e1", 1));
    s = sceneReducer(s, ev("discovery.worker.started", { workerId: "w0", slot: 0 }, "e2", 2));
    s = sceneReducer(s, ev("discovery.worker.progress", { workerId: "w0", profilesScanned: 7, candidatesFound: 2, partialNetwork: false }, "e3", 3));
    expect(s.islands[0]).toMatchObject({ status: "lit", scanned: 7, kept: 2 });
    s = sceneReducer(s, ev("discovery.worker.progress", { workerId: "w0", profilesScanned: 5, candidatesFound: 1, partialNetwork: false }, "e4", 4));
    expect(s.islands[0]).toMatchObject({ scanned: 7, kept: 1 });
    s = sceneReducer(s, ev("discovery.worker.completed", { workerId: "w0", slot: 0, candidatesFound: 0 }, "e5", 5));
    expect(s.islands[0]).toMatchObject({ status: "done", scanned: 7, kept: 1 });
    expect(s.islands[1]).toMatchObject({ status: "dim", scanned: 0, kept: 0 });
  });
});
