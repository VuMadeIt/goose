/**
 * DeliveryService (J2): in-app deliveries, forward requests, recipient invites and first replies.
 *
 * Rules enforced here (AGENTS.md "Who forwards an invite", spec §6, §14):
 * - In-app delivery only to eligible, opted-in, unblocked Goose profiles.
 * - External candidates are reached only through the route's intermediary, by hand.
 *   Goose never sends DMs, SMS or email to recipients.
 * - Only the intermediary sees or acts on a forward request. A guest session can't forward.
 * - Each confirmed recipient gets one single-use link that never outlives the bottle.
 * - Expiry and withdrawal are checked against server time on every redeem and first reply.
 *   They never close a conversation that already exists.
 * - Status goes pending_forward → link_issued → sent (redeemed) → replied. link_issued is not delivered.
 * - The sender never learns a recipient's identity from delivery status.
 */
import type {
  Actor, Bottle, Candidate, DeliveryService, ForwardRequest, ForwardRequestView, InviteView, IssuedInvite,
} from "@/shared/contracts";
import { fail } from "@/server/auth/errors";
import { failUnsavedCandidates } from "./errors";
import type { Publish } from "@/server/auth/event-bus";
import type { GuestSessionRepo } from "@/server/auth/guest";
import { hashToken, newToken } from "@/server/auth/tokens";
import { firstName } from "@/server/profiles/profile-service";
import type { BlockRepo, FriendshipRepo, ProfileRepo } from "@/server/profiles/repo";
import { actorKey, identitiesOf, scopeOf } from "./identity";
import { cleanText, inviteText } from "./invite-copy";
import type { BottleReader, DeliveryRecord, DeliveryStore, ForwardRequestRecord, Suggestion } from "./store";

export type ForwardRef = { token: string } | { id: string };

export type DeliveryServiceDeps = {
  store: DeliveryStore;
  bottles: BottleReader;
  profiles: ProfileRepo;
  friendships: FriendshipRepo;
  blocks: BlockRepo;
  guests: GuestSessionRepo;
  publish: Publish;
  /** Public origin for links, e.g. https://goose.example. */
  appUrl: () => string;
  /** How an external candidate is labeled for the intermediary (their own mutual). */
  externalLabel?: (c: Candidate) => string;
  now?: () => Date;
  newId?: () => string;
};

export type InviteState = "open" | "yours" | "used" | "expired" | "withdrawn";
export type InviteViewEx = InviteView & { state: InviteState; deliveryId: string | null; conversationId: string | null };

export type IncomingLetter = { deliveryId: string; bottleId: string; messageBody: string; viaFirstName: string | null; expiresAt: string; channel: "in_app" | "forwarded" };

export type RouteStatus = {
  deliveryId: string;
  channel: "in_app" | "forwarded";
  status: DeliveryRecord["status"];
  /** First name of the intermediary on this route, or "a mutual" for an external one. Never the recipient. */
  via: string | null;
  /**
   * Who this route is for, as the sender already saw them on the release card (Goose display name
   * or public @handle). Null when the intermediary picked someone themselves: their note stays private.
   */
  target: string | null;
  conversationId: string | null;
};

const MAX_RECIPIENTS_PER_FORWARD = 10;

/** Strips server-only fields before a forward request leaves the service. */
const publicForward = (fr: ForwardRequestRecord): ForwardRequest => ({
  id: fr.id, bottleId: fr.bottleId, intermediaryProfileId: fr.intermediaryProfileId, intermediaryExternalId: fr.intermediaryExternalId,
  status: fr.status, expiresAt: fr.expiresAt, decidedAt: fr.decidedAt,
});

export class RealDeliveryService implements DeliveryService {
  private now: () => Date;
  private newId: () => string;
  constructor(private deps: DeliveryServiceDeps) {
    this.now = deps.now ?? (() => new Date());
    this.newId = deps.newId ?? (() => crypto.randomUUID());
  }

  // ── Helpers ────────────────────────────────────────────────────────────────
  private bottleState(b: Bottle | null): "live" | "expired" | "withdrawn" | "missing" {
    if (!b) return "missing";
    if (b.status === "withdrawn" || b.withdrawnAt) return "withdrawn";
    if (b.status !== "active" || !b.expiresAt || this.now() >= new Date(b.expiresAt)) return "expired";
    return "live";
  }

  /** Server-time expiry/withdrawal check used by every release, redeem and first reply. */
  private async liveBottle(bottleId: string): Promise<Bottle & { expiresAt: string }> {
    const b = await this.deps.bottles.get(bottleId);
    const state = this.bottleState(b);
    if (state === "missing") fail("not_found", "message not found");
    if (state === "withdrawn") fail("expired", "the sender withdrew this message");
    if (state === "expired") fail("expired", "this message has expired");
    return b as Bottle & { expiresAt: string };
  }

  private async name(profileId: string | null, full = false): Promise<string | null> {
    if (!profileId) return null;
    const displayName = (await this.deps.profiles.get(profileId))?.displayName;
    return full ? (displayName ?? null) : firstName(displayName);
  }

  private link(path: string) {
    return `${this.deps.appUrl().replace(/\/$/, "")}${path}`;
  }

  private async suggestionLabel(c: Candidate): Promise<string> {
    if (c.ref.kind === "profile") return (await this.deps.profiles.get(c.ref.profileId))?.displayName ?? c.displayLabel;
    return this.deps.externalLabel?.(c) ?? c.displayLabel;
  }

  private async isRecipient(actor: Actor, d: DeliveryRecord) {
    const ids = await identitiesOf(actor, this.deps.guests);
    return (d.recipientProfileId !== null && ids.includes(d.recipientProfileId)) || (d.recipientGuestId !== null && ids.includes(d.recipientGuestId));
  }

  // ── Release side (called by BottleService.release) ────────────────────────
  async createDeliveries(bottleId: string, candidates: Candidate[]): Promise<DeliveryRecord[]> {
    const b = await this.liveBottle(bottleId);
    const existing = await this.deps.store.listDeliveries({ bottleId });
    // Every delivery points at a saved discovery candidate. Check before writing anything, so an
    // unsaved result never leaves a half-made release (e.g. a forward request with nothing to send).
    const fresh = [...new Set(candidates.map((c) => c.candidateRowId))].filter((id) => !existing.some((d) => d.candidateRowId === id));
    if (fresh.length && (await this.deps.store.missingCandidateRows(fresh)).length) failUnsavedCandidates();
    const created: DeliveryRecord[] = [];
    const groups = new Map<string, { profileId: string | null; externalId: string | null; items: Array<{ c: Candidate; label: string }> }>();
    const base = { bottleId, recipientGuestId: null, createdAt: this.now().toISOString(), repliedAt: null, recipientLabel: null };

    for (const c of candidates) {
      if (existing.some((d) => d.candidateRowId === c.candidateRowId) || created.some((d) => d.candidateRowId === c.candidateRowId)) continue;
      const path = c.paths[0];
      if (!path) continue;
      const viaProfile = path.intermediary.kind === "profile" ? path.intermediary.profileId : null;

      if (c.deliveryChannel === "in_app" && c.ref.kind === "profile") {
        const r = await this.deps.profiles.get(c.ref.profileId);
        const eligible = r && r.deliveryOptIn && r.id !== b.senderId && !(await this.deps.blocks.isBlockedEitherWay(b.senderId, r.id));
        const dup = !!r && [...existing, ...created].some((d) => d.recipientProfileId === r.id);
        if (!eligible || dup) continue;
        const d = await this.deps.store.insertDelivery({
          ...base, id: this.newId(), channel: "in_app", recipientProfileId: r.id, intermediaryProfileId: viaProfile,
          forwardRequestId: null, candidateRowId: c.candidateRowId, status: "sent",
        });
        created.push(d);
        this.deps.publish({ type: "delivery.sent", bottleId, scope: [b.senderId, r.id], payload: { deliveryId: d.id, channel: "in_app" } });
        continue;
      }

      if (viaProfile && (viaProfile === b.senderId || (await this.deps.blocks.isBlockedEitherWay(b.senderId, viaProfile)))) continue;
      const viaExternal = path.intermediary.kind === "external" ? path.intermediary.externalId : null;
      const key = viaProfile ? `p:${viaProfile}` : `x:${viaExternal}`;
      const g = groups.get(key) ?? { profileId: viaProfile, externalId: viaExternal, items: [] };
      g.items.push({ c, label: await this.suggestionLabel(c) });
      groups.set(key, g);
    }

    for (const g of groups.values()) {
      const suggestions: Suggestion[] = g.items.map((i) => ({ candidateRowId: i.c.candidateRowId, label: i.label }));
      const fr = await this.forwardRequestFor(b, g.profileId, g.externalId, suggestions);
      for (const { c } of g.items) {
        created.push(
          await this.deps.store.insertDelivery({
            ...base, id: this.newId(), channel: "forwarded", recipientProfileId: null, intermediaryProfileId: g.profileId,
            forwardRequestId: fr.id, candidateRowId: c.candidateRowId, status: "pending_forward",
          }),
        );
      }
    }
    return created;
  }

  /** One forward request per intermediary per bottle: reuses an open one, else creates it and emits forward.requested. */
  private async forwardRequestFor(b: Bottle & { expiresAt: string }, profileId: string | null, externalId: string | null, suggestions: Suggestion[]) {
    const open = (await this.deps.store.listForwardRequests({ bottleId: b.id })).find(
      (x) => x.status === "pending" && ((profileId && x.intermediaryProfileId === profileId) || (externalId && x.intermediaryExternalId === externalId)),
    );
    if (open) {
      const merged = [...open.suggestions, ...suggestions.filter((s) => !open.suggestions.some((o) => o.candidateRowId === s.candidateRowId))];
      return this.deps.store.updateForwardRequest(open.id, { suggestions: merged });
    }
    const fr = await this.deps.store.insertForwardRequest({
      id: this.newId(), bottleId: b.id, intermediaryProfileId: profileId, intermediaryExternalId: externalId, status: "pending",
      expiresAt: b.expiresAt, decidedAt: null, tokenHash: hashToken(newToken()), createdAt: this.now().toISOString(), suggestions,
    });
    this.deps.publish({
      type: "forward.requested", bottleId: b.id, scope: profileId ? [b.senderId, profileId] : [b.senderId],
      payload: { forwardRequestId: fr.id, intermediaryLabel: (await this.name(profileId)) ?? "a mutual" },
    });
    return fr;
  }

  /** "Ask a friend to pass it on" (empty-discovery fallback): a forward request with no suggestions. */
  async askFriendToForward(actor: Actor, bottleId: string, friendProfileId: string): Promise<ForwardRequest> {
    const b = await this.liveBottle(bottleId);
    if (actor.kind !== "profile" || actor.profileId !== b.senderId) return fail("not_found", "message not found");
    const f = await this.deps.friendships.findPair(b.senderId, friendProfileId);
    if (f?.status !== "accepted" || (await this.deps.blocks.isBlockedEitherWay(b.senderId, friendProfileId))) fail("forbidden", "you can only ask a friend");
    return publicForward(await this.forwardRequestFor(b, friendProfileId, null, []));
  }

  /** Sender gets a fresh forward-request link to send to an intermediary who isn't on Goose yet. Rotates the token. */
  async forwardLinkForSender(actor: Actor, forwardRequestId: string): Promise<{ url: string }> {
    const fr = await this.deps.store.getForwardRequest(forwardRequestId);
    const b = fr ? await this.liveBottle(fr.bottleId) : null;
    if (!fr || !b || actor.kind !== "profile" || actor.profileId !== b.senderId) return fail("not_found", "forward request not found");
    if (fr.status !== "pending") fail("conflict", `this request is ${fr.status}`);
    const token = newToken();
    await this.deps.store.updateForwardRequest(fr.id, { tokenHash: hashToken(token) });
    return { url: this.link(`/forward/${token}`) };
  }

  // ── Intermediary side ──────────────────────────────────────────────────────
  private async resolveForward(actor: Actor, ref: ForwardRef): Promise<ForwardRequestRecord> {
    if (actor.kind !== "profile") return fail("forbidden", "passing this on needs a Goose account");
    const fr = "token" in ref ? await this.deps.store.findForwardRequestByTokenHash(hashToken(ref.token)) : await this.deps.store.getForwardRequest(ref.id);
    if (!fr) return fail("not_found", "forward request not found");
    if (fr.intermediaryProfileId === actor.profileId) return fr;
    if ("token" in ref && fr.intermediaryProfileId === null) {
      // First sign-in through the link claims it for this account (spec §7 forward_requests).
      const b = await this.deps.bottles.get(fr.bottleId);
      if (b?.senderId === actor.profileId) fail("forbidden", "only the person you asked can pass this on");
      return this.deps.store.updateForwardRequest(fr.id, { intermediaryProfileId: actor.profileId });
    }
    return fail("forbidden", "only the person asked can pass this on");
  }

  private async viewOf(fr: ForwardRequestRecord): Promise<ForwardRequestView> {
    const b = await this.liveBottle(fr.bottleId);
    const pending = new Set((await this.deps.store.listDeliveries({ forwardRequestId: fr.id })).filter((d) => d.status === "pending_forward").map((d) => d.candidateRowId));
    return {
      request: publicForward(fr),
      senderFirstName: (await this.name(b.senderId)) ?? "a friend",
      messageBody: b.body,
      suggestions: fr.suggestions.filter((s) => pending.has(s.candidateRowId)),
    };
  }

  async getForwardRequest(actor: Actor, token: string) {
    return this.viewForward(actor, { token });
  }

  async viewForward(actor: Actor, ref: ForwardRef): Promise<ForwardRequestView> {
    return this.viewOf(await this.resolveForward(actor, ref));
  }

  /** Inbox: open "Can you pass this on?" requests for me. */
  async listMyForwardRequests(actor: Actor): Promise<ForwardRequestView[]> {
    if (actor.kind !== "profile") return [];
    const out: ForwardRequestView[] = [];
    for (const fr of await this.deps.store.listForwardRequests({ intermediaryProfileId: actor.profileId })) {
      if (fr.status !== "pending" || this.bottleState(await this.deps.bottles.get(fr.bottleId)) !== "live") continue;
      out.push(await this.viewOf(fr));
    }
    return out;
  }

  async acceptForward(actor: Actor, token: string, recipients: Array<{ candidateRowId: string | null; confirmedKnown: true; label: string }>) {
    return this.accept(actor, { token }, recipients);
  }

  async accept(actor: Actor, ref: ForwardRef, recipients: Array<{ candidateRowId: string | null; confirmedKnown: true; label: string }>): Promise<IssuedInvite[]> {
    const fr = await this.resolveForward(actor, ref);
    if (fr.status !== "pending") fail("conflict", `this request is ${fr.status}`);
    const b = await this.liveBottle(fr.bottleId);
    if (recipients.length === 0) fail("invalid", "confirm at least one person, or decline");
    if (recipients.length > MAX_RECIPIENTS_PER_FORWARD) fail("invalid", `at most ${MAX_RECIPIENTS_PER_FORWARD} people`);
    const me = (actor as Extract<Actor, { kind: "profile" }>).profileId;
    const deliveries = await this.deps.store.listDeliveries({ forwardRequestId: fr.id });
    const seen = new Set<string>();
    const plan: Array<{ delivery: DeliveryRecord | null; label: string }> = [];
    for (const r of recipients) {
      if (r.confirmedKnown !== true) fail("invalid", "confirm you know each person");
      const label = cleanText(r.label ?? "", 80);
      if (r.candidateRowId) {
        if (seen.has(r.candidateRowId)) continue;
        seen.add(r.candidateRowId);
        const d = deliveries.find((x) => x.candidateRowId === r.candidateRowId && x.status === "pending_forward");
        if (!d) fail("invalid", "that person isn't one of the suggestions");
        plan.push({ delivery: d!, label: label || fr.suggestions.find((s) => s.candidateRowId === r.candidateRowId)?.label || "Someone you know" });
      } else {
        if (!label) fail("invalid", "add a name or note for the person you picked");
        plan.push({ delivery: null, label });
      }
    }

    const forwarder = (await this.name(me)) ?? "a friend";
    const issued: IssuedInvite[] = [];
    for (const p of plan) {
      const d =
        p.delivery ??
        (await this.deps.store.insertDelivery({
          id: this.newId(), bottleId: b.id, channel: "forwarded", recipientProfileId: null, recipientGuestId: null, intermediaryProfileId: me,
          forwardRequestId: fr.id, candidateRowId: null, status: "pending_forward", createdAt: this.now().toISOString(), repliedAt: null, recipientLabel: null,
        }));
      const token = newToken();
      await this.deps.store.insertShareLink({
        id: this.newId(), kind: "recipient_invite", bottleId: b.id, deliveryId: d.id, forwardRequestId: fr.id, createdByProfileId: me,
        maxUses: 1, useCount: 0, expiresAt: b.expiresAt, revokedAt: null, tokenHash: hashToken(token), redeemedAt: null, redeemedByGuestId: null, redeemedByProfileId: null,
      });
      await this.deps.store.updateDelivery(d.id, { status: "link_issued", recipientLabel: p.label });
      const url = this.link(`/invite/${token}`);
      issued.push({ deliveryId: d.id, url, inviteText: inviteText("A", url, forwarder), expiresAt: b.expiresAt });
      this.deps.publish({ type: "delivery.link_issued", bottleId: b.id, scope: [b.senderId, me], payload: { deliveryId: d.id } });
    }
    // Suggestions the intermediary didn't confirm can't be reached on this route.
    for (const d of deliveries) if (d.status === "pending_forward" && !plan.some((p) => p.delivery?.id === d.id)) await this.deps.store.updateDelivery(d.id, { status: "declined" });
    await this.deps.store.updateForwardRequest(fr.id, { status: "accepted", decidedAt: this.now().toISOString() });
    this.deps.publish({ type: "forward.accepted", bottleId: b.id, scope: [b.senderId, me], payload: { forwardRequestId: fr.id, linksIssued: issued.length } });
    return issued;
  }

  async declineForward(actor: Actor, token: string) {
    return this.decline(actor, { token });
  }

  async decline(actor: Actor, ref: ForwardRef): Promise<void> {
    const fr = await this.resolveForward(actor, ref);
    if (fr.status !== "pending") fail("conflict", `this request is ${fr.status}`);
    const b = await this.deps.bottles.get(fr.bottleId);
    await this.deps.store.updateForwardRequest(fr.id, { status: "declined", decidedAt: this.now().toISOString() });
    for (const d of await this.deps.store.listDeliveries({ forwardRequestId: fr.id })) if (d.status === "pending_forward") await this.deps.store.updateDelivery(d.id, { status: "declined" });
    this.deps.publish({ type: "forward.declined", bottleId: fr.bottleId, scope: [b!.senderId, actorKey(actor)], payload: { forwardRequestId: fr.id } });
  }

  // ── Recipient side ─────────────────────────────────────────────────────────
  async viewInvite(token: string, viewer: Actor | null = null): Promise<InviteViewEx> {
    const link = await this.deps.store.findShareLinkByTokenHash(hashToken(token));
    if (!link) return fail("not_found", "this invite doesn't exist");
    const d = await this.deps.store.getDelivery(link.deliveryId);
    const b = await this.deps.bottles.get(link.bottleId);
    if (!d || !b) return fail("not_found", "this invite doesn't exist");
    const forwarderFirstName = (await this.name(link.createdByProfileId)) ?? "a friend";
    const yours = !!viewer && (await this.isRecipient(viewer, d));
    const conversation = yours ? await this.deps.store.findConversationByDelivery(d.id) : null;
    const bs = this.bottleState(b);
    let state: InviteState;
    if (yours) state = "yours";
    else if (bs === "withdrawn" || link.revokedAt) state = "withdrawn";
    else if (bs !== "live" || this.now() >= new Date(link.expiresAt)) state = "expired";
    else if (link.useCount >= link.maxUses) state = "used";
    else state = "open";
    // The message is shown only while it can still be answered, or to the person who already opened it.
    const showMessage = state === "open" || state === "yours";
    return {
      forwarderFirstName,
      senderLabel: "Someone in your extended circle",
      messageBody: showMessage ? b.body : "",
      expiresAt: b.expiresAt ?? link.expiresAt,
      canReply: (state === "open" || (state === "yours" && !conversation && d.status !== "passed")) && bs === "live",
      state,
      deliveryId: yours ? d.id : null,
      conversationId: conversation?.id ?? null,
    };
  }

  async redeemInvite(actor: Actor, token: string): Promise<{ deliveryId: string }> {
    const link = await this.deps.store.findShareLinkByTokenHash(hashToken(token));
    if (!link) return fail("not_found", "this invite doesn't exist");
    const d = await this.deps.store.getDelivery(link.deliveryId);
    if (!d) return fail("not_found", "this invite doesn't exist");
    if (await this.isRecipient(actor, d)) return { deliveryId: d.id };
    const b = await this.liveBottle(link.bottleId);
    if (actor.kind === "profile") {
      if (actor.profileId === b.senderId) fail("forbidden", "this is your own message");
      if (await this.deps.blocks.isBlockedEitherWay(actor.profileId, b.senderId)) fail("not_found", "this invite doesn't exist");
      const prior = (await this.deps.store.listDeliveries({ bottleId: b.id, recipientProfileId: actor.profileId }))[0];
      if (prior) return { deliveryId: prior.id };
    }
    const result = await this.deps.store.claimShareLink(link.id, actor.kind === "guest" ? { kind: "guest", id: actor.guestId } : { kind: "profile", id: actor.profileId }, this.now());
    if (result === "used_up") fail("conflict", "this invite was already opened by someone else");
    if (result === "revoked") fail("expired", "the sender withdrew this message");
    if (result === "expired") fail("expired", "this message has expired");
    if (result === "not_found") fail("not_found", "this invite doesn't exist");
    await this.deps.store.updateDelivery(d.id, {
      status: "sent",
      recipientGuestId: actor.kind === "guest" ? actor.guestId : null,
      recipientProfileId: actor.kind === "profile" ? actor.profileId : null,
    });
    this.deps.publish({ type: "delivery.sent", bottleId: b.id, scope: [b.senderId, actorKey(actor)], payload: { deliveryId: d.id, channel: "forwarded" } });
    return { deliveryId: d.id };
  }

  async reply(actor: Actor, deliveryId: string, text: string, clientNonce: string): Promise<{ conversationId: string }> {
    const d = await this.deps.store.getDelivery(deliveryId);
    if (!d || !(await this.isRecipient(actor, d))) return fail("not_found", "message not found");
    const existing = await this.deps.store.findConversationByDelivery(d.id);
    if (existing) return { conversationId: existing.id };
    const b = await this.liveBottle(d.bottleId);
    const body = cleanText(text, 4000);
    if (!body) fail("invalid", "write a reply first");
    if (!clientNonce || clientNonce.length > 100) fail("invalid", "missing client nonce");
    if (d.recipientProfileId && (await this.deps.blocks.isBlockedEitherWay(d.recipientProfileId, b.senderId))) fail("not_found", "message not found");

    const recipient = d.recipientProfileId ? { kind: "profile" as const, id: d.recipientProfileId } : { kind: "guest" as const, id: d.recipientGuestId! };
    const now = this.now().toISOString();
    const { conversation, created } = await this.deps.store.insertConversationIfAbsent({
      id: this.newId(), bottleId: b.id, deliveryId: d.id, participantA: { kind: "profile", id: b.senderId }, participantB: recipient, createdAt: now,
    });
    if (created) {
      await this.deps.store.insertMessageIfAbsent({ id: this.newId(), conversationId: conversation.id, sender: recipient, body, clientNonce, createdAt: now });
      await this.deps.store.updateDelivery(d.id, { status: "replied", repliedAt: now });
      this.deps.publish({
        type: "reply.received", bottleId: b.id, scope: [b.senderId, ...(await scopeOf(recipient, this.deps.guests))],
        payload: { deliveryId: d.id, conversationId: conversation.id },
      });
    }
    return { conversationId: conversation.id };
  }

  async pass(actor: Actor, deliveryId: string): Promise<void> {
    const d = await this.deps.store.getDelivery(deliveryId);
    if (!d || !(await this.isRecipient(actor, d))) return fail("not_found", "message not found");
    if (d.status === "replied") fail("conflict", "you already replied");
    await this.deps.store.updateDelivery(d.id, { status: "passed" });
  }

  /** Inbox letters: deliveries waiting for my reply (live bottles only). */
  async listIncoming(actor: Actor): Promise<IncomingLetter[]> {
    const ids = await identitiesOf(actor, this.deps.guests);
    const rows = [
      ...(actor.kind === "profile" ? await this.deps.store.listDeliveries({ recipientProfileId: actor.profileId }) : []),
      ...(await this.deps.store.listDeliveries({ recipientGuestIds: ids })),
    ];
    const out: IncomingLetter[] = [];
    for (const d of rows) {
      if (d.status !== "sent" && d.status !== "opened") continue;
      const b = await this.deps.bottles.get(d.bottleId);
      if (this.bottleState(b) !== "live" || (await this.deps.store.findConversationByDelivery(d.id))) continue;
      const viaId = d.channel === "forwarded" ? ((await this.deps.store.listShareLinks({ forwardRequestId: d.forwardRequestId! })).find((l) => l.deliveryId === d.id)?.createdByProfileId ?? null) : d.intermediaryProfileId;
      out.push({ deliveryId: d.id, bottleId: d.bottleId, messageBody: b!.body, viaFirstName: await this.name(viaId), expiresAt: b!.expiresAt!, channel: d.channel });
    }
    return out;
  }

  /** Sender's per-route status for one bottle. Never reveals who a recipient is. */
  async routeStatuses(actor: Actor, bottleId: string): Promise<RouteStatus[]> {
    const b = await this.deps.bottles.get(bottleId);
    if (!b || actor.kind !== "profile" || b.senderId !== actor.profileId) return fail("not_found", "message not found");
    const out: RouteStatus[] = [];
    for (const d of await this.deps.store.listDeliveries({ bottleId })) {
      const fr = d.forwardRequestId ? await this.deps.store.getForwardRequest(d.forwardRequestId) : null;
      const via = d.intermediaryProfileId ? await this.name(d.intermediaryProfileId) : fr ? (fr.intermediaryProfileId ? await this.name(fr.intermediaryProfileId) : "a mutual") : null;
      const conversation = d.status === "replied" ? await this.deps.store.findConversationByDelivery(d.id) : null;
      const target =
        d.channel === "in_app" && d.recipientProfileId
          ? await this.name(d.recipientProfileId, true)
          : d.candidateRowId
            ? (fr?.suggestions.find((s) => s.candidateRowId === d.candidateRowId)?.label ?? null)
            : null;
      out.push({ deliveryId: d.id, channel: d.channel, status: d.status, via, target, conversationId: conversation?.id ?? null });
    }
    return out;
  }

  /** Called by W2 on withdraw/expiry: closes open forward requests and unredeemed links. Conversations stay. */
  async revokeForBottle(bottleId: string): Promise<void> {
    const at = this.now().toISOString();
    for (const fr of await this.deps.store.listForwardRequests({ bottleId })) if (fr.status === "pending") await this.deps.store.updateForwardRequest(fr.id, { status: "revoked" });
    for (const l of await this.deps.store.listShareLinks({ bottleId })) if (l.useCount === 0) await this.deps.store.revokeShareLink(l.id, at);
  }
}
