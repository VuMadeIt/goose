import { describe, expect, it } from "vitest";
import { FIXTURE_ACTORS } from "@/shared/fixtures";
import { errorResponse } from "@/server/auth/http";
import { CANDIDATES_NOT_SAVED, isUnsavedCandidatesError } from "./errors";
import { as, harness } from "./test-helpers";

const friendB = as("demo_friend_b");
const confirmAll = (s: Array<{ candidateRowId: string; label: string }>) => s.map((x) => ({ candidateRowId: x.candidateRowId, confirmedKnown: true as const, label: x.label }));

describe("createDeliveries with candidates discovery never saved", () => {
  it("refuses with a recognisable error and writes nothing", async () => {
    const probe = harness();
    const cands = await probe.candidates("partial");
    const h = harness({ savedCandidateRows: new Set(cands.slice(1).map((c) => c.candidateRowId)) });
    const b = h.putBottle();
    const err = await h.ctx.delivery.createDeliveries(b.id, cands).catch((e) => e);
    expect(isUnsavedCandidatesError(err)).toBe(true);
    expect(err).toMatchObject({ code: "conflict", reason: CANDIDATES_NOT_SAVED, message: expect.stringMatching(/Search again/) });
    expect(await h.ctx.store.listDeliveries({ bottleId: b.id })).toEqual([]);
    expect(await h.ctx.store.listForwardRequests({ bottleId: b.id })).toEqual([]);
    expect(h.auth.bus.all()).toEqual([]);
  });

  it("only checks candidates that don't have a delivery yet, so a finished release stays idempotent", async () => {
    const probe = harness();
    const cands = await probe.candidates("partial");
    const h = harness({ savedCandidateRows: new Set(cands.map((c) => c.candidateRowId)) });
    const b = h.putBottle();
    expect((await h.ctx.delivery.createDeliveries(b.id, cands)).length).toBeGreaterThan(0);
    expect(await h.ctx.delivery.createDeliveries(b.id, cands)).toEqual([]);
  });

  it("route handlers expose the reason to clients", async () => {
    const h = harness({ savedCandidateRows: new Set() });
    const res = errorResponse(await h.ctx.delivery.createDeliveries(h.putBottle().id, await h.candidates()).catch((e) => e));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: { code: "conflict", reason: CANDIDATES_NOT_SAVED, message: expect.any(String) } });
  });
});

describe("createDeliveries", () => {
  it("delivers in-app to opted-in profiles and creates one forward request per intermediary for external candidates", async () => {
    const h = harness();
    const { deliveries } = await h.release("partial");
    const inApp = deliveries.filter((d) => d.channel === "in_app");
    const fwd = deliveries.filter((d) => d.channel === "forwarded");
    expect(inApp.map((d) => [d.recipientProfileId, d.status])).toEqual([["demo_target_2", "sent"]]);
    expect(fwd).toHaveLength(1);
    expect(fwd[0]).toMatchObject({ status: "pending_forward", intermediaryProfileId: "demo_friend_b", recipientProfileId: null, recipientGuestId: null });
    const frs = await h.ctx.store.listForwardRequests({});
    expect(frs).toHaveLength(1);
    expect(frs[0].expiresAt).toBe((await h.ctx.bottles.get(fwd[0].bottleId))!.expiresAt);
    expect(h.auth.bus.all().map((e) => e.type)).toEqual(["delivery.sent", "forward.requested"]);
  });

  it("is idempotent and never delivers twice to the same person", async () => {
    const h = harness();
    const { bottle, cands } = await h.release("partial");
    expect(await h.ctx.delivery.createDeliveries(bottle.id, cands)).toHaveLength(0);
    expect(await h.ctx.store.listDeliveries({ bottleId: bottle.id })).toHaveLength(2);
    expect(await h.ctx.store.listForwardRequests({ bottleId: bottle.id })).toHaveLength(1);
  });

  it("skips profiles that didn't opt in, blocked people and the sender", async () => {
    const h = harness();
    await h.auth.repos.profiles.update("demo_target_2", { deliveryOptIn: false });
    const b = h.putBottle();
    const cands = await h.candidates("sufficient");
    const forged = { ...cands[0], candidateRowId: "cand_self", ref: { kind: "profile" as const, profileId: "demo_sender" } };
    const blocked = { ...cands[0], candidateRowId: "cand_blocked", ref: { kind: "profile" as const, profileId: "demo_blocked" } };
    const ds = await h.ctx.delivery.createDeliveries(b.id, [...cands, forged, blocked]);
    const ids = ds.map((d) => d.recipientProfileId);
    expect(ids).not.toContain("demo_target_2");
    expect(ids).not.toContain("demo_sender");
    expect(ids).not.toContain("demo_blocked");
  });

  it("refuses an expired or withdrawn bottle", async () => {
    const h = harness();
    const b = h.putBottle({ expiresAt: new Date(h.clock.now.getTime() - 1).toISOString() });
    await expect(h.ctx.delivery.createDeliveries(b.id, await h.candidates())).rejects.toThrow(/expired/);
    const w = h.putBottle({ status: "withdrawn", withdrawnAt: h.clock.now.toISOString() });
    await expect(h.ctx.delivery.createDeliveries(w.id, await h.candidates())).rejects.toThrow(/withdrew/);
  });
});

describe("forward requests", () => {
  it("only the intermediary can see or act on it; guests can't forward", async () => {
    const h = harness();
    await h.release();
    const [fr] = await h.ctx.store.listForwardRequests({});
    const guest = await h.verifiedGuest("g@x.co");
    for (const who of [FIXTURE_ACTORS.sender, as("demo_friend_a"), guest]) await expect(h.ctx.delivery.viewForward(who, { id: fr.id })).rejects.toThrow();
    const view = await h.ctx.delivery.viewForward(friendB, { id: fr.id });
    expect(view.senderFirstName).toBe("Wajeeh");
    expect(view.messageBody).toBe("Anyone into game design?");
    expect(view.suggestions).toHaveLength(1);
    expect(view.request).not.toHaveProperty("tokenHash");
    expect((await h.ctx.delivery.listMyForwardRequests(friendB)).map((v) => v.request.id)).toEqual([fr.id]);
    expect(await h.ctx.delivery.listMyForwardRequests(as("demo_friend_a"))).toEqual([]);
  });

  it("accept issues one single-use link per confirmed recipient; link_issued is not delivered", async () => {
    const h = harness();
    await h.release();
    const [fr] = await h.ctx.store.listForwardRequests({});
    const view = await h.ctx.delivery.viewForward(friendB, { id: fr.id });
    const issued = await h.ctx.delivery.accept(friendB, { id: fr.id }, confirmAll(view.suggestions));
    expect(issued).toHaveLength(1);
    expect(issued[0].url).toMatch(/^https:\/\/goose\.test\/invite\/[A-Za-z0-9_-]{43}$/);
    expect(issued[0].inviteText).toContain("A stray goose has come to find you.");
    expect(issued[0].inviteText).toContain("Passed along by Jay.");
    expect((await h.ctx.store.getDelivery(issued[0].deliveryId))!.status).toBe("link_issued");
    expect(await h.ctx.store.findShareLinkByTokenHash(h.tokenOf(issued[0].url))).toBeNull(); // only the hash is stored
    await expect(h.ctx.delivery.accept(friendB, { id: fr.id }, confirmAll(view.suggestions))).rejects.toThrow(/accepted/);
  });

  it("validates recipients: suggestions only, or someone else with a note; unconfirmed suggestions become declined", async () => {
    const h = harness();
    await h.release();
    const [fr] = await h.ctx.store.listForwardRequests({});
    await expect(h.ctx.delivery.accept(friendB, { id: fr.id }, [{ candidateRowId: "cand_demo_target_1", confirmedKnown: true, label: "" }])).rejects.toThrow(/isn't one of/);
    await expect(h.ctx.delivery.accept(friendB, { id: fr.id }, [{ candidateRowId: null, confirmedKnown: true, label: "  " }])).rejects.toThrow(/note/);
    await expect(h.ctx.delivery.accept(friendB, { id: fr.id }, [])).rejects.toThrow(/at least one/);
    const issued = await h.ctx.delivery.accept(friendB, { id: fr.id }, [{ candidateRowId: null, confirmedKnown: true, label: "Sam from climbing" }]);
    const fresh = (await h.ctx.store.getDelivery(issued[0].deliveryId))!;
    expect(fresh).toMatchObject({ candidateRowId: null, status: "link_issued", recipientLabel: "Sam from climbing" });
    const suggested = (await h.ctx.store.listDeliveries({ forwardRequestId: fr.id })).find((d) => d.candidateRowId);
    expect(suggested!.status).toBe("declined");
  });

  it("decline costs nothing and the sender sees declined, no reason", async () => {
    const h = harness();
    const { bottle } = await h.release();
    const [fr] = await h.ctx.store.listForwardRequests({});
    await h.ctx.delivery.decline(friendB, { id: fr.id });
    const routes = await h.ctx.delivery.routeStatuses(FIXTURE_ACTORS.sender, bottle.id);
    expect(routes.find((r) => r.channel === "forwarded")).toMatchObject({ status: "declined", via: "Jay" });
    expect(h.auth.bus.all().at(-1)!.type).toBe("forward.declined");
    await expect(h.ctx.delivery.accept(friendB, { id: fr.id }, [{ candidateRowId: null, confirmedKnown: true, label: "x" }])).rejects.toThrow(/declined/);
  });

  it("ask-a-friend creates a forward request with no suggestions, for accepted friends only", async () => {
    const h = harness();
    const b = h.putBottle();
    await expect(h.ctx.delivery.askFriendToForward(FIXTURE_ACTORS.sender, b.id, "demo_target_1")).rejects.toThrow(/friend/);
    await expect(h.ctx.delivery.askFriendToForward(as("demo_friend_a"), b.id, "demo_sender")).rejects.toThrow(/not found/);
    const fr = await h.ctx.delivery.askFriendToForward(FIXTURE_ACTORS.sender, b.id, "demo_friend_a");
    const view = await h.ctx.delivery.viewForward(as("demo_friend_a"), { id: fr.id });
    expect(view.suggestions).toEqual([]);
    const issued = await h.ctx.delivery.accept(as("demo_friend_a"), { id: fr.id }, [{ candidateRowId: null, confirmedKnown: true, label: "My cousin" }]);
    expect(issued).toHaveLength(1);
  });

  it("a non-Goose intermediary gets the link from the sender and claims it by signing in", async () => {
    const h = harness();
    const b = h.putBottle();
    const [ext] = (await h.candidates("partial")).filter((c) => c.deliveryChannel === "forwarded");
    const viaExternal = { ...ext, paths: [{ intermediary: { kind: "external" as const, platform: "instagram", externalId: "ig_someone" }, edgeKind: "observed_mutual" as const, verified: false }] };
    await h.ctx.delivery.createDeliveries(b.id, [viaExternal]);
    const [fr] = await h.ctx.store.listForwardRequests({ bottleId: b.id });
    expect(fr.intermediaryProfileId).toBeNull();
    await expect(h.ctx.delivery.forwardLinkForSender(friendB, fr.id)).rejects.toThrow();
    const first = await h.ctx.delivery.forwardLinkForSender(FIXTURE_ACTORS.sender, fr.id);
    const { url } = await h.ctx.delivery.forwardLinkForSender(FIXTURE_ACTORS.sender, fr.id);
    await expect(h.ctx.delivery.viewForward(as("demo_loner"), { token: h.tokenOf(first.url) })).rejects.toThrow(/not found/); // rotated
    await expect(h.ctx.delivery.viewForward(FIXTURE_ACTORS.sender, { token: h.tokenOf(url) })).rejects.toThrow(/only the person/);
    await h.ctx.delivery.viewForward(as("demo_loner"), { token: h.tokenOf(url) });
    await expect(h.ctx.delivery.viewForward(as("demo_target_1"), { token: h.tokenOf(url) })).rejects.toThrow(/only the person/);
    expect((await h.ctx.store.getForwardRequest(fr.id))!.intermediaryProfileId).toBe("demo_loner");
  });
});

describe("invites, redeem and reply", () => {
  async function issued(h: ReturnType<typeof harness>) {
    const r = await h.release();
    const [fr] = await h.ctx.store.listForwardRequests({});
    const view = await h.ctx.delivery.viewForward(friendB, { id: fr.id });
    const [inv] = await h.ctx.delivery.accept(friendB, { id: fr.id }, confirmAll(view.suggestions));
    return { ...r, inv, token: h.tokenOf(inv.url) };
  }

  it("full forward → open → redeem → reply flow, single use, private conversation", async () => {
    const h = harness();
    const { inv, token, bottle } = await issued(h);
    const open = await h.ctx.delivery.viewInvite(token);
    expect(open).toMatchObject({ state: "open", forwarderFirstName: "Jay", messageBody: bottle.body, canReply: true, deliveryId: null });

    const guest = await h.verifiedGuest("recipient@x.co");
    const { deliveryId } = await h.ctx.delivery.redeemInvite(guest, token);
    expect(deliveryId).toBe(inv.deliveryId);
    expect((await h.ctx.store.getDelivery(deliveryId))!.status).toBe("sent");
    expect((await h.ctx.delivery.redeemInvite(guest, token)).deliveryId).toBe(deliveryId); // same person again is fine

    const other = await h.verifiedGuest("someone-else@x.co");
    await expect(h.ctx.delivery.redeemInvite(other, token)).rejects.toThrow(/already opened/);
    const seenByOther = await h.ctx.delivery.viewInvite(token, other);
    expect(seenByOther).toMatchObject({ state: "used", messageBody: "", canReply: false });

    const { conversationId } = await h.ctx.delivery.reply(guest, deliveryId, "Hi! I prototype odd game mechanics.", "n1");
    expect((await h.ctx.delivery.reply(guest, deliveryId, "dup", "n1")).conversationId).toBe(conversationId);
    expect((await h.ctx.store.getDelivery(deliveryId))!.status).toBe("replied");
    const msgs = await h.ctx.messaging.listMessages(FIXTURE_ACTORS.sender, conversationId);
    expect(msgs.map((m) => m.body)).toEqual(["Hi! I prototype odd game mechanics."]);
    await expect(h.ctx.messaging.listMessages(friendB, conversationId)).rejects.toThrow(/not found/);
    const reply = h.auth.bus.all().find((e) => e.type === "reply.received")!;
    expect(reply.scope.sort()).toEqual(["demo_sender", (guest as { guestId: string }).guestId].sort());
    expect(await h.ctx.delivery.viewInvite(token, guest)).toMatchObject({ state: "yours", conversationId, canReply: false });
  });

  it("only the recipient can reply or pass", async () => {
    const h = harness();
    const { token } = await issued(h);
    const guest = await h.verifiedGuest("r@x.co");
    const { deliveryId } = await h.ctx.delivery.redeemInvite(guest, token);
    await expect(h.ctx.delivery.reply(await h.verifiedGuest("x@x.co"), deliveryId, "hi", "n")).rejects.toThrow(/not found/);
    await expect(h.ctx.delivery.reply(friendB, deliveryId, "hi", "n")).rejects.toThrow(/not found/);
    await h.ctx.delivery.pass(guest, deliveryId);
    expect((await h.ctx.store.getDelivery(deliveryId))!.status).toBe("passed");
  });

  it("the sender can't redeem their own message", async () => {
    const h = harness();
    const { token } = await issued(h);
    await expect(h.ctx.delivery.redeemInvite(FIXTURE_ACTORS.sender, token)).rejects.toThrow(/own message/);
  });

  it("expiry (server time) blocks redeem and first reply but not an existing conversation", async () => {
    const h = harness();
    const { token, deliveries } = await issued(h);
    const inApp = deliveries.find((d) => d.channel === "in_app")!;
    const { conversationId } = await h.ctx.delivery.reply(as("demo_target_2"), inApp.id, "before expiry", "n1");
    h.advance(25 * 3600_000);
    await expect(h.ctx.delivery.redeemInvite(await h.verifiedGuest("late@x.co"), token)).rejects.toThrow(/expired/);
    expect(await h.ctx.delivery.viewInvite(token)).toMatchObject({ state: "expired", messageBody: "", canReply: false });
    await expect(h.ctx.messaging.send(FIXTURE_ACTORS.sender, conversationId, "still here", "n2")).resolves.toBeTruthy();
    expect(await h.ctx.delivery.listIncoming(as("demo_target_2"))).toEqual([]);
  });

  it("first reply after expiry is refused even for a redeemed link", async () => {
    const h = harness();
    const { token } = await issued(h);
    const guest = await h.verifiedGuest("r@x.co");
    const { deliveryId } = await h.ctx.delivery.redeemInvite(guest, token);
    h.advance(24 * 3600_000);
    await expect(h.ctx.delivery.reply(guest, deliveryId, "too late", "n")).rejects.toThrow(/expired/);
  });

  it("withdraw revokes open forward requests and unredeemed links", async () => {
    const h = harness();
    const { token, bottle } = await issued(h);
    const b2 = await h.release();
    const [, fr2] = await h.ctx.store.listForwardRequests({});
    h.ctx.devBottles!.put({ ...bottle, status: "withdrawn", withdrawnAt: h.clock.now.toISOString() });
    await h.ctx.delivery.revokeForBottle(bottle.id);
    await expect(h.ctx.delivery.redeemInvite(await h.verifiedGuest("w@x.co"), token)).rejects.toThrow(/withdrew/);
    expect((await h.ctx.delivery.viewInvite(token)).state).toBe("withdrawn");
    h.ctx.devBottles!.put({ ...b2.bottle, status: "withdrawn", withdrawnAt: h.clock.now.toISOString() });
    await h.ctx.delivery.revokeForBottle(b2.bottle.id);
    expect((await h.ctx.store.getForwardRequest(fr2.id))!.status).toBe("revoked");
    await expect(h.ctx.delivery.accept(friendB, { id: fr2.id }, [{ candidateRowId: null, confirmedKnown: true, label: "x" }])).rejects.toThrow();
  });

  it("in-app recipients see the letter in their inbox with the route's intermediary", async () => {
    const h = harness();
    await h.release();
    const letters = await h.ctx.delivery.listIncoming(as("demo_target_2"));
    expect(letters).toHaveLength(1);
    expect(letters[0]).toMatchObject({ viaFirstName: "James", channel: "in_app", messageBody: "Anyone into game design?" });
  });

  it("route statuses never reveal who a recipient is", async () => {
    const h = harness();
    const { token, bottle } = await issued(h);
    const guest = await h.verifiedGuest("r@x.co");
    await h.ctx.delivery.redeemInvite(guest, token);
    const routes = await h.ctx.delivery.routeStatuses(FIXTURE_ACTORS.sender, bottle.id);
    const json = JSON.stringify(routes);
    expect(json).not.toContain((guest as { guestId: string }).guestId);
    expect(json).not.toContain("demo_target_2");
    expect(json).not.toContain("ig_ext_target_4");
    expect(routes.map((r) => r.status).sort()).toEqual(["sent", "sent"]);
    // Only the names the sender already saw on their own release card.
    expect(routes.find((r) => r.channel === "in_app")!.target).toBe("Priya S");
    expect(routes.find((r) => r.channel === "forwarded")!.target).toMatch(/^@/);
    await expect(h.ctx.delivery.routeStatuses(friendB, bottle.id)).rejects.toThrow(/not found/);
  });

  it("route statuses keep an intermediary's own pick private", async () => {
    const h = harness();
    const { bottle } = await h.release();
    const fr = (await h.ctx.delivery.listMyForwardRequests(friendB))[0]!;
    await h.ctx.delivery.accept(friendB, { id: fr.request.id }, [{ candidateRowId: null, confirmedKnown: true, label: "Sam from climbing" }]);
    const routes = await h.ctx.delivery.routeStatuses(FIXTURE_ACTORS.sender, bottle.id);
    expect(JSON.stringify(routes)).not.toContain("Sam from climbing");
    expect(routes.find((r) => r.status === "link_issued")).toMatchObject({ target: null, via: "Jay" });
  });

  it("a guest who upgrades to a profile keeps the conversation", async () => {
    const h = harness();
    const { token } = await issued(h);
    const guest = (await h.verifiedGuest("up@x.co")) as { kind: "guest"; guestId: string };
    const { deliveryId } = await h.ctx.delivery.redeemInvite(guest, token);
    const { conversationId } = await h.ctx.delivery.reply(guest, deliveryId, "hello", "n1");
    const profile = await h.auth.profileService.create(null, { displayName: "New Person" });
    await h.auth.guestService.upgrade(guest.guestId, profile.id);
    const me = as(profile.id);
    expect((await h.ctx.messaging.listConversations(me)).map((c) => c.id)).toEqual([conversationId]);
    await h.ctx.messaging.send(me, conversationId, "now with an account", "n2");
    expect((await h.ctx.delivery.reply(me, deliveryId, "x", "n3")).conversationId).toBe(conversationId);
  });
});
