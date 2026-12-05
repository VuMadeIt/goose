/** Cross-instance live events: two ScopedEventBus "instances" joined by a relay, plus the Supabase relay's wire format. */
import { describe, expect, it, vi } from "vitest";
import type { Actor, GooseEvent } from "@/shared/contracts";
import { flushRelays, relaysPending, ScopedEventBus } from "./event-bus";
import { LocalRelayHub, SupabaseRealtimeRelay, topicFor, type RealtimeChannelLike, type RealtimeClientLike, type RelayMessage } from "./realtime";

const alice: Actor = { kind: "profile", profileId: "11111111-1111-4111-8111-111111111111" };
const bob: Actor = { kind: "profile", profileId: "22222222-2222-4222-8222-222222222222" };
const carol: Actor = { kind: "guest", guestId: "33333333-3333-4333-8333-333333333333" };
const quiet = () => {};
const tick = () => new Promise((r) => setTimeout(r, 0));

function twoInstances() {
  const hub = new LocalRelayHub();
  const a = new ScopedEventBus(undefined, hub.relay(), quiet);
  const b = new ScopedEventBus(undefined, hub.relay(), quiet);
  return { hub, a, b };
}
const reply = (scope: string[]) => ({ type: "reply.received" as const, bottleId: "b1", scope, payload: { deliveryId: "d1", conversationId: "c1" } });

describe("ScopedEventBus over a relay", () => {
  it("delivers an event published on one instance to a subscriber on another, by scope only", async () => {
    const { a, b } = twoInstances();
    const onBob: GooseEvent[] = [];
    const onCarol: GooseEvent[] = [];
    b.subscribe(bob, {}, (e) => onBob.push(e));
    b.subscribe(carol, {}, (e) => onCarol.push(e));
    const sent = a.publish(reply([alice.profileId, bob.profileId]));
    await flushRelays();
    expect(onBob.map((e) => e.id)).toEqual([sent.id]);
    expect(onCarol).toEqual([]);
    expect(onBob[0]).toMatchObject({ type: "reply.received", payload: sent.payload, createdAt: sent.createdAt });
  });

  it("ignores its own broadcasts and de-duplicates an event that arrives on two topics", async () => {
    const { a, b } = twoInstances();
    const onA: GooseEvent[] = [];
    const onB: GooseEvent[] = [];
    a.subscribe(alice, {}, (e) => onA.push(e));
    b.subscribe(alice, {}, (e) => onB.push(e));
    b.subscribe(bob, {}, (e) => onB.push(e));
    a.publish(reply([alice.profileId, bob.profileId]));
    await flushRelays();
    await tick();
    expect(onA).toHaveLength(1);
    expect(onB).toHaveLength(2); // one per subscriber (alice, bob)...
    expect(new Set(onB.map((e) => e.id)).size).toBe(1); // ...of the same single event
    expect(b.all()).toHaveLength(1);
  });

  it("re-sequences remote events so seq stays monotonic per instance", async () => {
    const { a, b } = twoInstances();
    b.subscribe(bob, {}, quiet);
    b.publish(reply([bob.profileId]));
    a.publish(reply([bob.profileId]));
    a.publish(reply([bob.profileId]));
    await flushRelays();
    expect(b.all().map((e) => e.seq)).toEqual([1, 2, 3]);
  });

  it("joins a person's topic only while someone streams to them", async () => {
    const hub = new LocalRelayHub();
    const relay = hub.relay();
    const bus = new ScopedEventBus(undefined, relay, quiet);
    const u1 = bus.subscribe(bob, {}, quiet);
    const u2 = bus.subscribe(bob, {}, quiet);
    expect(relay.joinedTopics()).toEqual([`t:${bob.profileId}`]);
    u1();
    u1();
    expect(relay.joinedTopics()).toHaveLength(1);
    u2();
    expect(relay.joinedTopics()).toEqual([]);
  });

  it("drops malformed relayed events", async () => {
    const hub = new LocalRelayHub();
    const b = new ScopedEventBus(undefined, hub.relay(), quiet);
    const got: GooseEvent[] = [];
    b.subscribe(bob, {}, (e) => got.push(e));
    await hub.broadcast(`t:${bob.profileId}`, { origin: "elsewhere", event: { type: "made.up", scope: [bob.profileId] } as unknown as GooseEvent });
    expect(got).toEqual([]);
  });

  it("a failing relay never breaks the publisher, and the failure is logged", async () => {
    const log = vi.fn();
    const relay = { publish: () => Promise.reject(new Error("down")), join: () => () => {}, onMessage: () => {} };
    const bus = new ScopedEventBus(undefined, relay, log);
    expect(bus.publish(reply([bob.profileId])).type).toBe("reply.received");
    expect(relaysPending()).toBe(true);
    await flushRelays();
    expect(relaysPending()).toBe(false);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("relay publish failed"), expect.any(Error));
  });

  it("replays after a known event id, and nothing for an id this instance never saw", () => {
    const bus = new ScopedEventBus();
    const [e1, e2, e3] = [1, 2, 3].map(() => bus.publish(reply([bob.profileId])));
    const ids = (afterId?: string) => {
      const got: string[] = [];
      bus.subscribe(bob, { afterId }, (e) => got.push(e.id))();
      return got;
    };
    expect(ids()).toEqual([e1.id, e2.id, e3.id]);
    expect(ids(e1.id)).toEqual([e2.id, e3.id]);
    expect(ids("unknown")).toEqual([]);
    expect(e1.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("SupabaseRealtimeRelay", () => {
  const secret = "test-secret-test-secret-test-secret";
  function fakeClient() {
    const channels: Array<{ topic: string; opts: unknown; cb?: (m: { payload: unknown }) => void; removed: boolean }> = [];
    const client: RealtimeClientLike = {
      channel(topic, opts) {
        const rec = { topic, opts, cb: undefined as undefined | ((m: { payload: unknown }) => void), removed: false };
        channels.push(rec);
        const ch: RealtimeChannelLike & { rec: typeof rec } = {
          rec,
          on(_t, _f, cb) {
            rec.cb = cb;
            return ch;
          },
          subscribe() {
            return ch;
          },
        };
        return ch;
      },
      removeChannel(ch) {
        (ch as unknown as { rec: { removed: boolean } }).rec.removed = true;
        return Promise.resolve("ok");
      },
    };
    return { client, channels };
  }

  it("publishes one private broadcast per scope member in a single REST call", async () => {
    const fetchMock = vi.fn(async () => new Response("", { status: 202 }));
    const relay = new SupabaseRealtimeRelay({ url: "https://proj.supabase.co/", serviceKey: "svc", topicSecret: secret, client: fakeClient().client, fetch: fetchMock as unknown as typeof fetch });
    const event = { id: "e", type: "reply.received", scope: [alice.profileId, bob.profileId] } as unknown as GooseEvent;
    await relay.publish([alice.profileId, bob.profileId, bob.profileId], { origin: "i1", event });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://proj.supabase.co/realtime/v1/api/broadcast");
    expect(init.headers).toMatchObject({ apikey: "svc", authorization: "Bearer svc" });
    const body = JSON.parse(init.body as string);
    expect(body.messages).toEqual([alice, bob].map((p) => ({ topic: topicFor(secret, (p as { profileId: string }).profileId), event: "goose", payload: { origin: "i1", event }, private: true })));
  });

  it("topics are keyed by the secret, never the raw id", () => {
    const t = topicFor(secret, bob.profileId);
    expect(t).toMatch(/^goose:inbox:[A-Za-z0-9_-]{32}$/);
    expect(t).not.toContain(bob.profileId);
    expect(topicFor("other-secret", bob.profileId)).not.toBe(t);
  });

  it("surfaces a rejected broadcast", async () => {
    const relay = new SupabaseRealtimeRelay({ url: "https://p.supabase.co", serviceKey: "svc", topicSecret: secret, client: fakeClient().client, fetch: (async () => new Response("nope", { status: 401 })) as typeof fetch });
    await expect(relay.publish([bob.profileId], { origin: "i", event: {} as GooseEvent })).rejects.toThrow(/401/);
  });

  it("joins private channels, dispatches valid payloads and leaves on the last unsubscribe", () => {
    const { client, channels } = fakeClient();
    const relay = new SupabaseRealtimeRelay({ url: "https://p.supabase.co", serviceKey: "svc", topicSecret: secret, client, fetch: vi.fn() as unknown as typeof fetch });
    const got: RelayMessage[] = [];
    relay.onMessage((m) => got.push(m));
    const leave1 = relay.join(bob.profileId);
    const leave2 = relay.join(bob.profileId);
    expect(channels).toHaveLength(1);
    expect(channels[0]).toMatchObject({ topic: topicFor(secret, bob.profileId), opts: { config: { private: true, broadcast: { self: false } } } });
    channels[0].cb!({ payload: { origin: "x", event: { id: "e1" } } });
    channels[0].cb!({ payload: "garbage" });
    channels[0].cb!({ payload: { event: { id: "no-origin" } } });
    expect(got).toEqual([{ origin: "x", event: { id: "e1" } }]);
    leave1();
    expect(channels[0].removed).toBe(false);
    leave2();
    expect(channels[0].removed).toBe(true);
  });
});
