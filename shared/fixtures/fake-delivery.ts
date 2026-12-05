/**
 * In-memory fakes for BottleService, DeliveryService and MessagingService.
 * They enforce the real rules (server-time expiry, idempotency, one reply per
 * delivery, forwarding only by the intermediary) so lanes can build against them.
 */
import type {
  Actor, Bottle, BottleService, Candidate, Conversation, Delivery, DeliveryService, ForwardRequest,
  ForwardRequestView, InviteView, IssuedInvite, Message, MessagingService, Participant, ReleaseInput,
} from "../contracts";
import type { DiscoveryService } from "../contracts";
import type { InMemoryEventBus } from "./event-bus";
import { FIXTURE_PROFILES } from "./graph";

const actorId = (a: Actor) => (a.kind === "profile" ? a.profileId : a.guestId);
const asParticipant = (a: Actor): Participant => (a.kind === "profile" ? { kind: "profile", id: a.profileId } : { kind: "guest", id: a.guestId });
const firstName = (profileId: string | null) => FIXTURE_PROFILES.find((p) => p.id === profileId)?.displayName ?? "a friend";

export class GooseError extends Error {
  constructor(public code: "not_found" | "forbidden" | "expired" | "conflict" | "invalid", message: string) {
    super(message);
  }
}

export type FakeStoreOptions = { bus: InMemoryEventBus; now?: () => Date; discovery: DiscoveryService };

/** One shared in-memory store so the three fakes see the same data. */
export class FakeGooseBackend {
  readonly bottles = new Map<string, Bottle & { senderId: string }>();
  readonly deliveries = new Map<string, Delivery>();
  readonly forwardRequests = new Map<string, ForwardRequest & { token: string; candidateRowIds: string[] }>();
  readonly invites = new Map<string, { deliveryId: string; useCount: number; maxUses: number; forwarderId: string }>();
  readonly conversations = new Map<string, Conversation>();
  readonly messages = new Map<string, Message[]>();
  private idem = new Map<string, string>();
  private n = 0;
  readonly now: () => Date;

  constructor(private opts: FakeStoreOptions) {
    this.now = opts.now ?? (() => new Date());
  }
  id(prefix: string) {
    return `${prefix}_${++this.n}`;
  }
  get bus() {
    return this.opts.bus;
  }
  get discovery() {
    return this.opts.discovery;
  }
  assertLive(bottleId: string) {
    const b = this.bottles.get(bottleId);
    if (!b) throw new GooseError("not_found", "bottle not found");
    if (b.status === "withdrawn") throw new GooseError("expired", "bottle withdrawn");
    if (b.expiresAt && this.now() >= new Date(b.expiresAt)) {
      if (b.status !== "expired") {
        this.bottles.set(bottleId, { ...b, status: "expired" });
        this.bus.publish({ type: "bottle.expired", bottleId, scope: [b.senderId], payload: {} });
      }
      throw new GooseError("expired", "bottle expired");
    }
    return b;
  }
}

export class FakeBottleService implements BottleService {
  constructor(private db: FakeGooseBackend, private delivery: DeliveryService) {}

  async release(actor: Actor, input: ReleaseInput) {
    if (actor.kind !== "profile") throw new GooseError("forbidden", "guests cannot release bottles");
    const key = `${actor.profileId}:${input.idempotencyKey}`;
    const prior = [...this.db.bottles.values()].find((b) => (b as { idem?: string }).idem === key);
    if (prior) return { bottleId: prior.id, status: prior.status };
    if (new Date(input.expiresAt) <= this.db.now()) throw new GooseError("invalid", "expiry must be in the future");

    let candidates: Candidate[] = [];
    if (input.draft.discoveryRunId) {
      const result = await this.db.discovery.getResults(actor, input.draft.discoveryRunId);
      candidates = result.candidates.filter((c) => input.selectedCandidateRowIds.includes(c.candidateRowId));
      if (candidates.length !== input.selectedCandidateRowIds.length) throw new GooseError("invalid", "selected candidate not in discovery run");
    }
    const now = this.db.now().toISOString();
    const bottle = {
      id: this.db.id("bottle"), senderId: actor.profileId, body: input.draft.body, audienceDescription: input.draft.audienceDescription,
      discoveryRunId: input.draft.discoveryRunId, createdAt: now, releasedAt: now, expiresAt: input.expiresAt, withdrawnAt: null,
      status: "active" as const, idem: key,
    };
    this.db.bottles.set(bottle.id, bottle);
    // bottle.released always comes before any delivery/forward event for this bottle.
    this.db.bus.publish({ type: "bottle.released", bottleId: bottle.id, scope: [actor.profileId], payload: { expiresAt: input.expiresAt, deliveryCount: candidates.length } });
    await this.delivery.createDeliveries(bottle.id, candidates);
    return { bottleId: bottle.id, status: bottle.status };
  }

  async withdraw(actor: Actor, bottleId: string) {
    const b = this.db.bottles.get(bottleId);
    if (!b || actorId(actor) !== b.senderId) throw new GooseError("not_found", "bottle not found");
    this.db.bottles.set(bottleId, { ...b, status: "withdrawn", withdrawnAt: this.db.now().toISOString() });
    for (const [id, fr] of this.db.forwardRequests) if (fr.bottleId === bottleId && fr.status === "pending") this.db.forwardRequests.set(id, { ...fr, status: "revoked" });
    this.db.bus.publish({ type: "bottle.withdrawn", bottleId, scope: [b.senderId], payload: {} });
  }

  async get(actor: Actor, bottleId: string) {
    const b = this.db.bottles.get(bottleId);
    if (!b || actorId(actor) !== b.senderId) throw new GooseError("not_found", "bottle not found");
    return b;
  }

  async listMine(actor: Actor) {
    return [...this.db.bottles.values()].filter((b) => b.senderId === actorId(actor));
  }
}

export class FakeDeliveryService implements DeliveryService {
  constructor(private db: FakeGooseBackend) {}

  async createDeliveries(bottleId: string, candidates: Candidate[]): Promise<Delivery[]> {
    const b = this.db.assertLive(bottleId);
    const created: Delivery[] = [];
    const byIntermediary = new Map<string, Candidate[]>();
    for (const c of candidates) {
      const via = c.paths[0].intermediary;
      const viaId = via.kind === "profile" ? via.profileId : null;
      const base = { bottleId, intermediaryProfileId: viaId, candidateRowId: c.candidateRowId, recipientGuestId: null, createdAt: this.db.now().toISOString(), repliedAt: null };
      if (c.deliveryChannel === "in_app" && c.ref.kind === "profile") {
        const d: Delivery = { ...base, id: this.db.id("delivery"), channel: "in_app", recipientProfileId: c.ref.profileId, forwardRequestId: null, status: "sent" };
        this.db.deliveries.set(d.id, d);
        created.push(d);
        this.db.bus.publish({ type: "delivery.sent", bottleId, scope: [b.senderId, c.ref.profileId], payload: { deliveryId: d.id, channel: "in_app" } });
      } else if (viaId) {
        byIntermediary.set(viaId, [...(byIntermediary.get(viaId) ?? []), c]);
      }
    }
    for (const [viaId, cs] of byIntermediary) {
      const token = `fwd_${this.db.id("tok")}`;
      const fr = { id: this.db.id("fr"), bottleId, intermediaryProfileId: viaId, intermediaryExternalId: null, status: "pending" as const, expiresAt: b.expiresAt!, decidedAt: null, token, candidateRowIds: cs.map((c) => c.candidateRowId) };
      this.db.forwardRequests.set(fr.id, fr);
      for (const c of cs) {
        const d: Delivery = { id: this.db.id("delivery"), bottleId, channel: "forwarded", recipientProfileId: null, recipientGuestId: null, intermediaryProfileId: viaId, forwardRequestId: fr.id, candidateRowId: c.candidateRowId, status: "pending_forward", createdAt: this.db.now().toISOString(), repliedAt: null };
        this.db.deliveries.set(d.id, d);
        created.push(d);
      }
      this.db.bus.publish({ type: "forward.requested", bottleId, scope: [b.senderId, viaId], payload: { forwardRequestId: fr.id, intermediaryLabel: firstName(viaId) } });
    }
    return created;
  }

  private findForward(token: string) {
    const fr = [...this.db.forwardRequests.values()].find((x) => x.token === token);
    if (!fr) throw new GooseError("not_found", "forward request not found");
    return fr;
  }

  async getForwardRequest(actor: Actor, token: string): Promise<ForwardRequestView> {
    const fr = this.findForward(token);
    if (actor.kind !== "profile" || actor.profileId !== fr.intermediaryProfileId) throw new GooseError("forbidden", "only the intermediary can view this");
    const b = this.db.assertLive(fr.bottleId);
    return {
      request: fr, senderFirstName: firstName(b.senderId), messageBody: b.body,
      suggestions: fr.candidateRowIds.map((id) => ({ candidateRowId: id, label: "Someone in your network" })),
    };
  }

  async acceptForward(actor: Actor, token: string, recipients: Array<{ candidateRowId: string | null; confirmedKnown: true; label: string }>): Promise<IssuedInvite[]> {
    const fr = this.findForward(token);
    if (actor.kind !== "profile" || actor.profileId !== fr.intermediaryProfileId) throw new GooseError("forbidden", "only the intermediary can forward");
    if (fr.status !== "pending") throw new GooseError("conflict", `forward request is ${fr.status}`);
    const b = this.db.assertLive(fr.bottleId);
    const issued: IssuedInvite[] = [];
    for (const r of recipients) {
      let d = [...this.db.deliveries.values()].find((x) => x.forwardRequestId === fr.id && r.candidateRowId && x.candidateRowId === r.candidateRowId);
      if (!d) {
        d = { id: this.db.id("delivery"), bottleId: fr.bottleId, channel: "forwarded", recipientProfileId: null, recipientGuestId: null, intermediaryProfileId: actor.profileId, forwardRequestId: fr.id, candidateRowId: null, status: "pending_forward", createdAt: this.db.now().toISOString(), repliedAt: null };
      }
      d = { ...d, status: "link_issued" };
      this.db.deliveries.set(d.id, d);
      const inviteToken = `inv_${this.db.id("tok")}`;
      this.db.invites.set(inviteToken, { deliveryId: d.id, useCount: 0, maxUses: 1, forwarderId: actor.profileId });
      issued.push({
        deliveryId: d.id, url: `/invite/${inviteToken}`, expiresAt: b.expiresAt!,
        inviteText: `A stray goose has come to find you. 🪿\n\nSomeone in your extended circle sent something your way.\n\nOpen it here: /invite/${inviteToken}\n\nPassed along by ${firstName(actor.profileId)}.`,
      });
      this.db.bus.publish({ type: "delivery.link_issued", bottleId: fr.bottleId, scope: [b.senderId, actor.profileId], payload: { deliveryId: d.id } });
    }
    this.db.forwardRequests.set(fr.id, { ...fr, status: "accepted", decidedAt: this.db.now().toISOString() });
    this.db.bus.publish({ type: "forward.accepted", bottleId: fr.bottleId, scope: [b.senderId, actor.profileId], payload: { forwardRequestId: fr.id, linksIssued: issued.length } });
    return issued;
  }

  async declineForward(actor: Actor, token: string) {
    const fr = this.findForward(token);
    if (actor.kind !== "profile" || actor.profileId !== fr.intermediaryProfileId) throw new GooseError("forbidden", "only the intermediary can decline");
    const b = this.db.bottles.get(fr.bottleId)!;
    this.db.forwardRequests.set(fr.id, { ...fr, status: "declined", decidedAt: this.db.now().toISOString() });
    for (const [id, d] of this.db.deliveries) if (d.forwardRequestId === fr.id) this.db.deliveries.set(id, { ...d, status: "declined" });
    this.db.bus.publish({ type: "forward.declined", bottleId: fr.bottleId, scope: [b.senderId, actor.profileId], payload: { forwardRequestId: fr.id } });
  }

  private findInvite(token: string) {
    const inv = this.db.invites.get(token);
    if (!inv) throw new GooseError("not_found", "invite not found");
    const d = this.db.deliveries.get(inv.deliveryId)!;
    return { inv, d };
  }

  async viewInvite(token: string): Promise<InviteView> {
    const { inv, d } = this.findInvite(token);
    const b = this.db.bottles.get(d.bottleId)!;
    let canReply = true;
    try { this.db.assertLive(d.bottleId); } catch { canReply = false; }
    return { forwarderFirstName: firstName(inv.forwarderId), senderLabel: "Someone in your extended circle", messageBody: b.body, expiresAt: b.expiresAt!, canReply };
  }

  async redeemInvite(actor: Actor, token: string) {
    const { inv, d } = this.findInvite(token);
    const b = this.db.assertLive(d.bottleId);
    const already = actor.kind === "guest" ? d.recipientGuestId === actor.guestId : d.recipientProfileId === actor.profileId;
    if (already) return { deliveryId: d.id };
    if (inv.useCount >= inv.maxUses) throw new GooseError("conflict", "invite already used");
    inv.useCount++;
    const next: Delivery = { ...d, status: "sent", recipientGuestId: actor.kind === "guest" ? actor.guestId : null, recipientProfileId: actor.kind === "profile" ? actor.profileId : null };
    this.db.deliveries.set(d.id, next);
    this.db.bus.publish({ type: "delivery.sent", bottleId: d.bottleId, scope: [b.senderId, actorId(actor)], payload: { deliveryId: d.id, channel: "forwarded" } });
    return { deliveryId: d.id };
  }

  async reply(actor: Actor, deliveryId: string, text: string, clientNonce: string) {
    const d = this.db.deliveries.get(deliveryId);
    const me = actorId(actor);
    if (!d || (d.recipientProfileId !== me && d.recipientGuestId !== me)) throw new GooseError("not_found", "delivery not found");
    const existing = [...this.db.conversations.values()].find((c) => c.deliveryId === deliveryId);
    if (existing) return { conversationId: existing.id };
    const b = this.db.assertLive(d.bottleId);
    const now = this.db.now().toISOString();
    const conv: Conversation = { id: this.db.id("conv"), bottleId: d.bottleId, deliveryId, participantA: { kind: "profile", id: b.senderId }, participantB: asParticipant(actor), createdAt: now };
    this.db.conversations.set(conv.id, conv);
    this.db.messages.set(conv.id, [{ id: this.db.id("msg"), conversationId: conv.id, sender: asParticipant(actor), body: text, clientNonce, createdAt: now }]);
    this.db.deliveries.set(deliveryId, { ...d, status: "replied", repliedAt: now });
    this.db.bus.publish({ type: "reply.received", bottleId: d.bottleId, scope: [b.senderId, me], payload: { deliveryId, conversationId: conv.id } });
    return { conversationId: conv.id };
  }

  async pass(actor: Actor, deliveryId: string) {
    const d = this.db.deliveries.get(deliveryId);
    const me = actorId(actor);
    if (!d || (d.recipientProfileId !== me && d.recipientGuestId !== me)) throw new GooseError("not_found", "delivery not found");
    this.db.deliveries.set(deliveryId, { ...d, status: "passed" });
  }
}

export class FakeMessagingService implements MessagingService {
  constructor(private db: FakeGooseBackend) {}

  private member(actor: Actor, c: Conversation) {
    const me = actorId(actor);
    return c.participantA.id === me || c.participantB.id === me;
  }

  async listConversations(actor: Actor) {
    return [...this.db.conversations.values()].filter((c) => this.member(actor, c)).map((c) => {
      const msgs = this.db.messages.get(c.id) ?? [];
      return { ...c, unread: 0, lastMessage: msgs.at(-1) ?? null };
    });
  }

  async listMessages(actor: Actor, conversationId: string) {
    const c = this.db.conversations.get(conversationId);
    if (!c || !this.member(actor, c)) throw new GooseError("not_found", "conversation not found");
    return this.db.messages.get(conversationId) ?? [];
  }

  async send(actor: Actor, conversationId: string, body: string, clientNonce: string) {
    const c = this.db.conversations.get(conversationId);
    if (!c || !this.member(actor, c)) throw new GooseError("not_found", "conversation not found");
    const msgs = this.db.messages.get(conversationId) ?? [];
    const dup = msgs.find((m) => m.clientNonce === clientNonce);
    if (dup) return dup;
    const m: Message = { id: this.db.id("msg"), conversationId, sender: asParticipant(actor), body, clientNonce, createdAt: this.db.now().toISOString() };
    this.db.messages.set(conversationId, [...msgs, m]);
    const other = c.participantA.id === actorId(actor) ? c.participantB.id : c.participantA.id;
    this.db.bus.publish({ type: "message.received", scope: [other, actorId(actor)], payload: { conversationId, messageId: m.id } });
    return m;
  }
}
