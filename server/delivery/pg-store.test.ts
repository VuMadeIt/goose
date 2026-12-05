/**
 * J2 on Postgres (PGlite with all migrations + the J1/J2 RPC drafts):
 *   1. DeliveryStore contract cases, run against both the in-memory and the Postgres store.
 *   2. The full flow on the real services over Postgres repositories: release → forward request →
 *      accept → guest redeem → reply → chat, then W2's withdraw_bottle revoking an open link.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor, Candidate } from "@/shared/contracts";
import { createAuthContext } from "@/server/auth/context";
import { createTestDb, type TestDb } from "@/server/auth/pg-test-db";
import { createDeliveryContext } from "./context";
import { isUnsavedCandidatesError } from "./errors";
import { PgDeliveryStore } from "./pg-store";
import { InMemoryDeliveryStore, type DeliveryRecord, type DeliveryStore, type ForwardRequestRecord, type ShareLinkRecord } from "./store";

let pg: TestDb;
beforeAll(async () => {
  pg = await createTestDb();
}, 60_000);

const id = () => crypto.randomUUID();
const T0 = Date.now();
const at = (s: number) => new Date(T0 + s * 1000).toISOString();

async function profile(name: string, deliveryOptIn = false) {
  return (await pg.one<{ id: string }>(`insert into public.profiles (display_name, delivery_opt_in) values ($1, $2) returning id`, [name, deliveryOptIn])).id;
}
async function bottle(senderId: string, hours = 24) {
  return (await pg.one<{ id: string }>(
    `insert into public.bottles (sender_id, body, audience_spec, created_at, released_at, expires_at, status, idempotency_key)
     values ($1, 'Anyone into game design?', '{"description":"game design"}', $2, $2, $3, 'active', $4) returning id`,
    [senderId, at(0), at(hours * 3600), id()],
  )).id;
}
async function candidateRows(senderId: string, n: number) {
  const run = (await pg.one<{ id: string }>(
    `insert into public.discovery_runs (sender_id, goal, audience_spec, deadline_at, status) values ($1, 'g', '{}', now(), 'completed') returning id`, [senderId],
  )).id;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const ext = (await pg.one<{ id: string }>(`insert into public.external_profiles (platform, external_id, username) values ('manual_import', $1, $2) returning id`, [id(), `u${i}`])).id;
    out.push((await pg.one<{ id: string }>(
      `insert into public.discovery_candidates (run_id, candidate_external_id, relevance, route_strength, confidence) values ($1, $2, 0.9, 0.9, 0.9) returning id`, [run, ext],
    )).id);
  }
  return out;
}

/** Rows that satisfy the foreign keys of both stores (the in-memory store ignores them). */
async function world() {
  const sender = await profile("Sender");
  const via = await profile("Friend");
  const target = await profile("Target", true);
  const bottleId = await bottle(sender);
  const [c1, c2, c3] = await candidateRows(sender, 3);
  return { sender, via, target, bottleId, c1, c2, c3 };
}

const impls: Array<[string, () => DeliveryStore]> = [
  ["in-memory", () => new InMemoryDeliveryStore()],
  ["postgres", () => new PgDeliveryStore(pg.rpc)],
];

describe.each(impls)("DeliveryStore contract (%s)", (_name, make) => {
  const fr = (w: Awaited<ReturnType<typeof world>>, over: Partial<ForwardRequestRecord> = {}): ForwardRequestRecord => ({
    id: id(), bottleId: w.bottleId, intermediaryProfileId: w.via, intermediaryExternalId: null, status: "pending", expiresAt: at(3600),
    decidedAt: null, tokenHash: `fr-${id()}`, createdAt: at(0), suggestions: [{ candidateRowId: w.c1, label: "Someone into game design" }], ...over,
  });
  const delivery = (w: Awaited<ReturnType<typeof world>>, over: Partial<DeliveryRecord>): DeliveryRecord => ({
    id: id(), bottleId: w.bottleId, channel: "forwarded", recipientProfileId: null, recipientGuestId: null, intermediaryProfileId: w.via,
    forwardRequestId: null, candidateRowId: null, status: "pending_forward", createdAt: at(0), repliedAt: null, recipientLabel: null, ...over,
  });

  it("forward requests and deliveries round-trip, patch and filter", async () => {
    const s = make();
    const w = await world();
    const f = await s.insertForwardRequest(fr(w));
    expect(await s.findForwardRequestByTokenHash(f.tokenHash)).toEqual(f);
    const merged = [...f.suggestions, { candidateRowId: w.c2, label: "Another one" }];
    const f2 = await s.updateForwardRequest(f.id, { suggestions: merged, status: "accepted", decidedAt: at(10) });
    expect(f2).toMatchObject({ suggestions: merged, status: "accepted", decidedAt: at(10), tokenHash: f.tokenHash });
    expect((await s.listForwardRequests({ intermediaryProfileId: w.via })).map((x) => x.id)).toEqual([f.id]);
    expect(await s.listForwardRequests({ intermediaryProfileId: w.target })).toEqual([]);

    const d = await s.insertDelivery(delivery(w, { forwardRequestId: f.id, candidateRowId: w.c1 }));
    expect(await s.getDelivery(d.id)).toEqual(d);
    await expect(s.insertDelivery(delivery(w, { forwardRequestId: f.id, candidateRowId: w.c1 }))).rejects.toMatchObject({ code: "conflict" });
    const inApp = await s.insertDelivery(delivery(w, { channel: "in_app", recipientProfileId: w.target, candidateRowId: w.c3, status: "sent" }));
    await expect(s.insertDelivery(delivery(w, { channel: "in_app", recipientProfileId: w.target, status: "sent" }))).rejects.toMatchObject({ code: "conflict" });
    const u = await s.updateDelivery(d.id, { status: "link_issued", recipientLabel: "my cousin" });
    expect(u).toMatchObject({ status: "link_issued", recipientLabel: "my cousin", candidateRowId: w.c1 });
    expect((await s.listDeliveries({ bottleId: w.bottleId })).map((x) => x.id).sort()).toEqual([d.id, inApp.id].sort());
    expect((await s.listDeliveries({ forwardRequestId: f.id })).map((x) => x.id)).toEqual([d.id]);
    expect((await s.listDeliveries({ recipientProfileId: w.target })).map((x) => x.id)).toEqual([inApp.id]);
    expect(await s.listDeliveries({ recipientGuestIds: [] })).toEqual([]);
    await expect(s.updateDelivery(id(), { status: "passed" })).rejects.toMatchObject({ code: "not_found" });
    await expect(s.updateForwardRequest(id(), { status: "declined" })).rejects.toMatchObject({ code: "not_found" });
  });

  it("share links: one per delivery, claimed once, owner re-claim is idempotent, revoke and expiry", async () => {
    const s = make();
    const w = await world();
    const f = await s.insertForwardRequest(fr(w));
    const mkLink = async (expiresIn = 3600) => {
      const d = await s.insertDelivery(delivery(w, { forwardRequestId: f.id, status: "link_issued" }));
      const l: ShareLinkRecord = {
        id: id(), kind: "recipient_invite", bottleId: w.bottleId, deliveryId: d.id, forwardRequestId: f.id, createdByProfileId: w.via,
        tokenHash: `sl-${id()}`, maxUses: 1, useCount: 0, expiresAt: at(expiresIn), revokedAt: null, redeemedAt: null, redeemedByGuestId: null, redeemedByProfileId: null,
      };
      return { d, l: await s.insertShareLink(l) };
    };
    const { d, l } = await mkLink();
    expect(await s.findShareLinkByTokenHash(l.tokenHash)).toEqual(l);
    await expect(s.insertShareLink({ ...l, id: id(), tokenHash: `sl-${id()}` })).rejects.toMatchObject({ code: "conflict" });
    const guestA = (await pg.one<{ id: string }>(`insert into public.guest_sessions (verified_contact_hash, verification_method, verified_at) values ($1, 'email_otp', now()) returning id`, [id()])).id;
    const guestB = (await pg.one<{ id: string }>(`insert into public.guest_sessions (verified_contact_hash, verification_method, verified_at) values ($1, 'email_otp', now()) returning id`, [id()])).id;
    const now = new Date(T0 + 60_000);
    const results = await Promise.all([s.claimShareLink(l.id, { kind: "guest", id: guestA }, now), s.claimShareLink(l.id, { kind: "guest", id: guestB }, now)]);
    expect(results.sort()).toEqual(["claimed", "used_up"]);
    const winner = results[0] === "claimed" ? guestA : guestB;
    expect(await s.claimShareLink(l.id, { kind: "guest", id: winner }, now)).toBe("already_yours");
    expect((await s.findShareLinkByTokenHash(l.tokenHash))).toMatchObject({ useCount: 1, redeemedByGuestId: winner });
    expect(await s.claimShareLink(id(), { kind: "guest", id: guestA }, now)).toBe("not_found");

    const r = await mkLink();
    await s.revokeShareLink(r.l.id, at(30));
    await s.revokeShareLink(r.l.id, at(40));
    expect((await s.findShareLinkByTokenHash(r.l.tokenHash))?.revokedAt).toBe(at(30));
    expect(await s.claimShareLink(r.l.id, { kind: "profile", id: w.target }, now)).toBe("revoked");
    const e = await mkLink(30);
    expect(await s.claimShareLink(e.l.id, { kind: "profile", id: w.target }, now)).toBe("expired");
    expect((await s.listShareLinks({ forwardRequestId: f.id })).map((x) => x.deliveryId).sort()).toEqual([d.id, r.d.id, e.d.id].sort());
  });

  it("one conversation per delivery, idempotent messages, read markers, close", async () => {
    const s = make();
    const w = await world();
    const d = await s.insertDelivery(delivery(w, { channel: "in_app", recipientProfileId: w.target, status: "sent" }));
    const conv = { id: id(), bottleId: w.bottleId, deliveryId: d.id, participantA: { kind: "profile" as const, id: w.sender }, participantB: { kind: "profile" as const, id: w.target }, createdAt: at(5) };
    const first = await s.insertConversationIfAbsent(conv);
    const again = await s.insertConversationIfAbsent({ ...conv, id: id() });
    expect(first).toEqual({ conversation: conv, created: true });
    expect(again).toEqual({ conversation: conv, created: false });
    expect(await s.findConversationByDelivery(d.id)).toEqual(conv);
    expect((await s.listConversationsFor([w.target])).map((c) => c.id)).toEqual([conv.id]);
    expect(await s.listConversationsFor([w.via])).toEqual([]);

    const m = { id: id(), conversationId: conv.id, sender: { kind: "profile" as const, id: w.target }, body: "hi!", clientNonce: "n1", createdAt: at(6) };
    expect(await s.insertMessageIfAbsent(m)).toEqual({ message: m, created: true });
    expect(await s.insertMessageIfAbsent({ ...m, id: id(), body: "dup" })).toEqual({ message: m, created: false });
    await s.insertMessageIfAbsent({ ...m, id: id(), clientNonce: "n2", sender: { kind: "profile", id: w.sender }, body: "hello", createdAt: at(7) });
    expect((await s.listMessages(conv.id)).map((x) => x.body)).toEqual(["hi!", "hello"]);

    expect(await s.getLastRead(conv.id, w.sender)).toBeNull();
    await s.setLastRead(conv.id, w.sender, at(6));
    await s.setLastRead(conv.id, w.sender, at(8));
    expect(await s.getLastRead(conv.id, w.sender)).toBe(at(8));

    expect(await s.closedBy(conv.id)).toBeNull();
    await s.closeConversation(conv.id, w.target);
    await s.closeConversation(conv.id, w.sender);
    expect(await s.closedBy(conv.id)).toBe(w.target);
  });
});

describe("unsaved discovery candidates on Postgres", () => {
  it("missingCandidateRows reports unsaved and non-UUID ids, in order", async () => {
    const store = new PgDeliveryStore(pg.rpc);
    const w = await world();
    const ghost = id();
    expect(await store.missingCandidateRows([w.c1, ghost, "cand_fixture", w.c2])).toEqual([ghost, "cand_fixture"]);
    expect(await store.missingCandidateRows([])).toEqual([]);
  });

  it("createDeliveries refuses before writing anything", async () => {
    const auth = createAuthContext({ rpc: pg.rpc, devVerifier: true });
    const ctx = createDeliveryContext(auth, { appUrl: () => "https://goose.test" });
    const w = await world();
    const base = {
      explanation: "x", evidence: [{ sourceType: "fixture" as const, sourceRef: "t", excerptOrSummary: "e", observedAt: at(0) }],
      relevance: 0.9, routeStrength: 0.9, confidence: 0.9, isStrong: true, missingSignals: [], deliveryChannel: "forwarded" as const, displayLabel: "Someone",
      paths: [{ intermediary: { kind: "profile" as const, profileId: w.via }, edgeKind: "friendship" as const, verified: true }],
    };
    const cands: Candidate[] = [
      { ...base, candidateRowId: w.c1, ref: { kind: "external", platform: "instagram", externalId: "a" } },
      { ...base, candidateRowId: id(), ref: { kind: "external", platform: "instagram", externalId: "b" } },
    ];
    const err = await ctx.delivery.createDeliveries(w.bottleId, cands).catch((e) => e);
    expect(isUnsavedCandidatesError(err)).toBe(true);
    expect(await ctx.store.listDeliveries({ bottleId: w.bottleId })).toEqual([]);
    expect(await ctx.store.listForwardRequests({ bottleId: w.bottleId })).toEqual([]);
  });

  it("the insert backstop maps the foreign-key violation to the same error", async () => {
    const store = new PgDeliveryStore(pg.rpc);
    const w = await world();
    const err = await store.insertDelivery({
      id: id(), bottleId: w.bottleId, channel: "in_app", recipientProfileId: w.target, recipientGuestId: null, intermediaryProfileId: w.via,
      forwardRequestId: null, candidateRowId: id(), status: "sent", createdAt: at(0), repliedAt: null, recipientLabel: null,
    }).catch((e) => e);
    expect(isUnsavedCandidatesError(err)).toBe(true);
  });
});

describe("the forward → invite → reply flow on Postgres", () => {
  it("runs end to end on the real services, and withdraw_bottle revokes open links", async () => {
    const auth = createAuthContext({ rpc: pg.rpc, devVerifier: true });
    const ctx = createDeliveryContext(auth, { appUrl: () => "https://goose.test" });
    expect(auth.storage).toBe("postgres");
    expect(ctx.store).toBeInstanceOf(PgDeliveryStore);
    const sender = await profile("Sam Sender");
    const friendA = await profile("Ari Friend");
    const friendB = await profile("Bea Friend");
    const target = await profile("Tess Target", true);
    for (const f of [friendA, friendB]) {
      const [a, b] = [sender, f].sort();
      await pg.db.query(`insert into public.friendships (user_a, user_b, status, requested_by, accepted_at) values ($1, $2, 'accepted', $1, now())`, [a, b]);
    }
    const as = (profileId: string): Actor => ({ kind: "profile", profileId });
    const bottleId = await bottle(sender);
    const [cIn, cExt1, cExt2] = await candidateRows(sender, 3);
    const base = {
      explanation: "likes game jams", evidence: [{ sourceType: "fixture" as const, sourceRef: "t", excerptOrSummary: "game jams", observedAt: at(0) }],
      relevance: 0.9, routeStrength: 0.9, confidence: 0.9, isStrong: true, missingSignals: [],
    };
    const cands: Candidate[] = [
      { ...base, candidateRowId: cIn, ref: { kind: "profile", profileId: target }, displayLabel: "A student in game design", deliveryChannel: "in_app",
        paths: [{ intermediary: { kind: "profile", profileId: friendA }, edgeKind: "friendship", verified: true }] },
      ...[cExt1, cExt2].map((c, i): Candidate => ({
        ...base, candidateRowId: c, ref: { kind: "external", platform: "instagram", externalId: `x${i}` }, displayLabel: `Someone into game design ${i}`,
        deliveryChannel: "forwarded", paths: [{ intermediary: { kind: "profile", profileId: friendB }, edgeKind: "friendship", verified: true }],
      })),
    ];

    // Release: in-app for the opted-in target, one forward request for Friend B. Idempotent.
    const ds = await ctx.delivery.createDeliveries(bottleId, cands);
    expect(ds.map((d) => [d.channel, d.status]).sort()).toEqual([["forwarded", "pending_forward"], ["forwarded", "pending_forward"], ["in_app", "sent"]]);
    expect(await ctx.delivery.createDeliveries(bottleId, cands)).toHaveLength(0);

    // Only Friend B sees the forward request; accepting issues one single-use link per confirmed person.
    expect(await ctx.delivery.listMyForwardRequests(as(friendA))).toEqual([]);
    const [view] = await ctx.delivery.listMyForwardRequests(as(friendB));
    expect(view.senderFirstName).toBe("Sam");
    expect(view.suggestions).toHaveLength(2);
    const issued = await ctx.delivery.accept(as(friendB), { id: view.request.id }, view.suggestions.map((s) => ({ candidateRowId: s.candidateRowId, confirmedKnown: true as const, label: s.label })));
    expect(issued).toHaveLength(2);
    const token = (u: string) => u.split("/").pop()!;
    expect((await ctx.store.getDelivery(issued[0].deliveryId))?.status).toBe("link_issued");

    // Anonymous read, guest verify, redeem, reply → conversation.
    expect((await ctx.delivery.viewInvite(token(issued[0].url))).state).toBe("open");
    const { devCode } = await auth.guestService.start("guest@example.com");
    const guestRow = await auth.guestService.verify("guest@example.com", devCode!);
    const guest: Actor = { kind: "guest", guestId: guestRow.id };
    const { deliveryId } = await ctx.delivery.redeemInvite(guest, token(issued[0].url));
    const { conversationId } = await ctx.delivery.reply(guest, deliveryId, "Yes! I make tiny weird games.", "nonce-1");
    expect((await ctx.delivery.reply(guest, deliveryId, "again", "nonce-1")).conversationId).toBe(conversationId);
    const other = await auth.guestService.verify("other@example.com", (await auth.guestService.start("other@example.com")).devCode!);
    await expect(ctx.delivery.redeemInvite({ kind: "guest", guestId: other.id }, token(issued[0].url))).rejects.toMatchObject({ code: "conflict" });

    // The in-app target replies too; the sender sees both conversations, with unread counts.
    const [letter] = await ctx.delivery.listIncoming(as(target));
    await ctx.delivery.reply(as(target), letter.deliveryId, "Me too!", "nonce-t");
    const mine = await ctx.messaging.listConversations(as(sender));
    expect(mine).toHaveLength(2);
    expect(mine.every((c) => c.unread === 1)).toBe(true);
    await ctx.messaging.send(as(sender), conversationId, "Nice to meet you", "s-1");
    await ctx.messaging.send(as(sender), conversationId, "Nice to meet you", "s-1");
    expect((await ctx.messaging.listMessages(guest, conversationId)).map((m) => m.body)).toEqual(["Yes! I make tiny weird games.", "Nice to meet you"]);
    await ctx.messaging.markRead(as(sender), conversationId);
    expect((await ctx.messaging.listConversations(as(sender))).find((c) => c.id === conversationId)?.unread).toBe(0);
    await expect(ctx.messaging.listMessages(as(friendB), conversationId)).rejects.toThrow();

    // Sender route status never names recipients.
    const routes = await ctx.delivery.routeStatuses(as(sender), bottleId);
    expect(JSON.stringify(routes)).not.toContain(guestRow.id);

    // W2's withdraw revokes the second, unredeemed link in SQL; the existing chat keeps working.
    expect((await pg.one<{ ok: boolean }>(`select public.withdraw_bottle($1, $2) as ok`, [bottleId, sender])).ok).toBe(true);
    expect((await ctx.delivery.viewInvite(token(issued[1].url))).state).toBe("withdrawn");
    await expect(ctx.delivery.redeemInvite(guest, token(issued[1].url))).rejects.toMatchObject({ code: "expired" });
    await ctx.messaging.send(guest, conversationId, "Still here", "g-2");

    // Guest upgrade keeps the conversation.
    const upgraded = await profile("Gus Guest");
    await auth.guestService.upgrade(guestRow.id, upgraded);
    expect((await ctx.messaging.listConversations(as(upgraded))).map((c) => c.id)).toEqual([conversationId]);
  });
});
