/**
 * Postgres DeliveryStore over the RPCs in supabase/migrations/20261205040000_delivery_store_rpc.sql.
 * Same interface and semantics as InMemoryDeliveryStore (contract tests in pg-store.test.ts run
 * against both). Constraints are enforced by the schema: unique deliveries per recipient and
 * candidate, one link per delivery, one conversation per delivery, one message per client nonce,
 * and link/forward-request expiry clamped to the bottle's.
 */
import type { Conversation, Message, Participant } from "@/shared/contracts";
import { fail } from "@/server/auth/errors";
import { first, iso, isoReq, isUuid, patchOf, rows, scalar, type Rpc, type RpcError } from "@/server/auth/pg";
import { failUnsavedCandidates } from "./errors";
import type { ClaimResult, DeliveryRecord, DeliveryStore, ForwardRequestRecord, Redeemer, ShareLinkRecord, Suggestion } from "./store";

type DeliveryRow = {
  id: string; bottle_id: string; channel: DeliveryRecord["channel"]; recipient_profile_id: string | null; recipient_guest_id: string | null;
  intermediary_profile_id: string | null; forward_request_id: string | null; candidate_row_id: string | null; status: DeliveryRecord["status"];
  created_at: string; replied_at: string | null; recipient_label: string | null;
};
const toDelivery = (r: DeliveryRow): DeliveryRecord => ({
  id: r.id, bottleId: r.bottle_id, channel: r.channel, recipientProfileId: r.recipient_profile_id, recipientGuestId: r.recipient_guest_id,
  intermediaryProfileId: r.intermediary_profile_id, forwardRequestId: r.forward_request_id, candidateRowId: r.candidate_row_id,
  status: r.status, createdAt: isoReq(r.created_at), repliedAt: iso(r.replied_at), recipientLabel: r.recipient_label,
});
const DELIVERY_PATCH = {
  status: "status", recipientProfileId: "recipient_profile_id", recipientGuestId: "recipient_guest_id",
  intermediaryProfileId: "intermediary_profile_id", repliedAt: "replied_at", recipientLabel: "recipient_label",
};

type ForwardRow = {
  id: string; bottle_id: string; intermediary_profile_id: string | null; intermediary_external_id: string | null; token_hash: string;
  status: ForwardRequestRecord["status"]; expires_at: string; decided_at: string | null; created_at: string; suggestions: Suggestion[] | string;
};
const toForward = (r: ForwardRow): ForwardRequestRecord => ({
  id: r.id, bottleId: r.bottle_id, intermediaryProfileId: r.intermediary_profile_id, intermediaryExternalId: r.intermediary_external_id,
  tokenHash: r.token_hash, status: r.status, expiresAt: isoReq(r.expires_at), decidedAt: iso(r.decided_at), createdAt: isoReq(r.created_at),
  suggestions: typeof r.suggestions === "string" ? (JSON.parse(r.suggestions) as Suggestion[]) : (r.suggestions ?? []),
});
const FORWARD_PATCH = {
  tokenHash: "token_hash", intermediaryProfileId: "intermediary_profile_id", status: "status", decidedAt: "decided_at",
  expiresAt: "expires_at", suggestions: "suggestions",
};

type LinkRow = {
  id: string; kind: "recipient_invite"; bottle_id: string; delivery_id: string; forward_request_id: string; created_by_profile_id: string;
  token_hash: string; max_uses: number; use_count: number; expires_at: string; redeemed_at: string | null;
  redeemed_by_guest_id: string | null; redeemed_by_profile_id: string | null; revoked_at: string | null;
};
const toLink = (r: LinkRow): ShareLinkRecord => ({
  id: r.id, kind: r.kind, bottleId: r.bottle_id, deliveryId: r.delivery_id, forwardRequestId: r.forward_request_id,
  createdByProfileId: r.created_by_profile_id, tokenHash: r.token_hash, maxUses: r.max_uses, useCount: r.use_count,
  expiresAt: isoReq(r.expires_at), redeemedAt: iso(r.redeemed_at), redeemedByGuestId: r.redeemed_by_guest_id,
  redeemedByProfileId: r.redeemed_by_profile_id, revokedAt: iso(r.revoked_at),
});

type ConversationRow = {
  id: string; bottle_id: string; delivery_id: string; participant_a_profile_id: string; participant_b_profile_id: string | null;
  participant_b_guest_id: string | null; created_at: string; closed_by_participant_id: string | null;
};
const toConversation = (r: ConversationRow): Conversation => ({
  id: r.id, bottleId: r.bottle_id, deliveryId: r.delivery_id,
  participantA: { kind: "profile", id: r.participant_a_profile_id },
  participantB: r.participant_b_profile_id ? { kind: "profile", id: r.participant_b_profile_id } : { kind: "guest", id: r.participant_b_guest_id! },
  createdAt: isoReq(r.created_at),
});

type MessageRow = { id: string; conversation_id: string; sender_profile_id: string | null; sender_guest_id: string | null; body: string; client_nonce: string; created_at: string };
const toMessage = (r: MessageRow): Message => ({
  id: r.id, conversationId: r.conversation_id,
  sender: r.sender_profile_id ? { kind: "profile", id: r.sender_profile_id } : { kind: "guest", id: r.sender_guest_id! },
  body: r.body, clientNonce: r.client_nonce, createdAt: isoReq(r.created_at),
});
const ofKind = (p: Participant, kind: Participant["kind"]) => (p.kind === kind ? p.id : null);

/** Backstop for the up-front check: the candidate row vanished or was never saved. */
const candidateFk = (e: RpcError) => {
  if (e.code === "23503" && /candidate_row_id/.test(e.message)) failUnsavedCandidates();
};

export class PgDeliveryStore implements DeliveryStore {
  constructor(private rpc: Rpc) {}

  // ── Deliveries ──
  async insertDelivery(d: DeliveryRecord) {
    const r = await first<DeliveryRow>(this.rpc, "goose_delivery_insert", {
      p_row: {
        id: d.id, bottle_id: d.bottleId, channel: d.channel, recipient_profile_id: d.recipientProfileId, recipient_guest_id: d.recipientGuestId,
        intermediary_profile_id: d.intermediaryProfileId, forward_request_id: d.forwardRequestId, candidate_row_id: d.candidateRowId,
        status: d.status, created_at: d.createdAt, replied_at: d.repliedAt, recipient_label: d.recipientLabel,
      },
    }, candidateFk);
    return toDelivery(r!);
  }
  async missingCandidateRows(ids: string[]) {
    // A non-UUID id (e.g. a fixture or provisional discovery id) can't be a saved row.
    const valid = ids.filter(isUuid);
    const missing = new Set(ids.filter((id) => !isUuid(id)));
    if (valid.length) {
      for (const r of await rows<{ candidate_row_id: string }>(this.rpc, "goose_candidate_rows_missing", { p_ids: valid })) missing.add(r.candidate_row_id);
    }
    return ids.filter((id) => missing.has(id));
  }
  async getDelivery(id: string) {
    const r = await first<DeliveryRow>(this.rpc, "goose_delivery_get", { p_id: id });
    return r ? toDelivery(r) : null;
  }
  async updateDelivery(id: string, patch: Partial<Omit<DeliveryRecord, "id" | "bottleId">>) {
    const r = await first<DeliveryRow>(this.rpc, "goose_delivery_update", { p_id: id, p_patch: patchOf(patch, DELIVERY_PATCH) });
    return r ? toDelivery(r) : fail("not_found", "delivery not found");
  }
  async listDeliveries(f: { bottleId?: string; recipientProfileId?: string; recipientGuestIds?: string[]; forwardRequestId?: string }) {
    if (f.recipientGuestIds && f.recipientGuestIds.length === 0) return [];
    return (
      await rows<DeliveryRow>(this.rpc, "goose_deliveries_find", {
        p_bottle: f.bottleId ?? null, p_recipient_profile: f.recipientProfileId ?? null,
        p_recipient_guests: f.recipientGuestIds ?? null, p_forward_request: f.forwardRequestId ?? null,
      })
    ).map(toDelivery);
  }

  // ── Forward requests ──
  async insertForwardRequest(fr: ForwardRequestRecord) {
    const r = await first<ForwardRow>(this.rpc, "goose_forward_request_insert", {
      p_row: {
        id: fr.id, bottle_id: fr.bottleId, intermediary_profile_id: fr.intermediaryProfileId, intermediary_external_id: fr.intermediaryExternalId,
        token_hash: fr.tokenHash, status: fr.status, expires_at: fr.expiresAt, decided_at: fr.decidedAt, created_at: fr.createdAt,
        suggestions: fr.suggestions,
      },
    });
    return toForward(r!);
  }
  async getForwardRequest(id: string) {
    const r = await first<ForwardRow>(this.rpc, "goose_forward_request_get", { p_id: id });
    return r ? toForward(r) : null;
  }
  async findForwardRequestByTokenHash(hash: string) {
    const r = await first<ForwardRow>(this.rpc, "goose_forward_request_by_hash", { p_hash: hash });
    return r ? toForward(r) : null;
  }
  async updateForwardRequest(id: string, patch: Partial<Omit<ForwardRequestRecord, "id" | "bottleId">>) {
    const r = await first<ForwardRow>(this.rpc, "goose_forward_request_update", { p_id: id, p_patch: patchOf(patch, FORWARD_PATCH) });
    return r ? toForward(r) : fail("not_found", "forward request not found");
  }
  async listForwardRequests(f: { bottleId?: string; intermediaryProfileId?: string }) {
    return (
      await rows<ForwardRow>(this.rpc, "goose_forward_requests_find", { p_bottle: f.bottleId ?? null, p_intermediary: f.intermediaryProfileId ?? null })
    ).map(toForward);
  }

  // ── Share links ──
  async insertShareLink(l: ShareLinkRecord) {
    const r = await first<LinkRow>(this.rpc, "goose_share_link_insert", {
      p_row: {
        id: l.id, kind: l.kind, bottle_id: l.bottleId, delivery_id: l.deliveryId, forward_request_id: l.forwardRequestId,
        created_by_profile_id: l.createdByProfileId, token_hash: l.tokenHash, max_uses: l.maxUses, use_count: l.useCount,
        expires_at: l.expiresAt, redeemed_at: l.redeemedAt, redeemed_by_guest_id: l.redeemedByGuestId,
        redeemed_by_profile_id: l.redeemedByProfileId, revoked_at: l.revokedAt,
      },
    });
    return toLink(r!);
  }
  async findShareLinkByTokenHash(hash: string) {
    const r = await first<LinkRow>(this.rpc, "goose_share_link_by_hash", { p_hash: hash });
    return r ? toLink(r) : null;
  }
  async listShareLinks(f: { bottleId?: string; forwardRequestId?: string }) {
    return (await rows<LinkRow>(this.rpc, "goose_share_links_find", { p_bottle: f.bottleId ?? null, p_forward_request: f.forwardRequestId ?? null })).map(toLink);
  }
  async revokeShareLink(id: string, at: string) {
    await rows(this.rpc, "goose_share_link_revoke", { p_id: id, p_at: at });
  }
  async claimShareLink(id: string, by: Redeemer, now: Date): Promise<ClaimResult> {
    return scalar<ClaimResult>(this.rpc, "goose_share_link_claim", {
      p_id: id, p_guest: by.kind === "guest" ? by.id : null, p_profile: by.kind === "profile" ? by.id : null, p_now: now.toISOString(),
    });
  }

  // ── Conversations ──
  async insertConversationIfAbsent(c: Conversation) {
    if (c.participantA.kind !== "profile") throw new Error("participant A is always the sender's profile");
    const r = await first<ConversationRow>(this.rpc, "goose_conversation_insert", {
      p_row: {
        id: c.id, bottle_id: c.bottleId, delivery_id: c.deliveryId, participant_a_profile_id: c.participantA.id,
        participant_b_profile_id: ofKind(c.participantB, "profile"), participant_b_guest_id: ofKind(c.participantB, "guest"),
        created_at: c.createdAt, closed_by_participant_id: null,
      },
    });
    if (r) return { conversation: toConversation(r), created: true };
    const existing = await this.findConversationByDelivery(c.deliveryId);
    if (!existing) throw new Error("conversation insert conflicted but none found");
    return { conversation: existing, created: false };
  }
  private async conversationRow(id: string) {
    return first<ConversationRow>(this.rpc, "goose_conversation_get", { p_id: id });
  }
  async getConversation(id: string) {
    const r = await this.conversationRow(id);
    return r ? toConversation(r) : null;
  }
  async findConversationByDelivery(deliveryId: string) {
    const r = await first<ConversationRow>(this.rpc, "goose_conversation_by_delivery", { p_delivery: deliveryId });
    return r ? toConversation(r) : null;
  }
  async listConversationsFor(participantIds: string[]) {
    if (!participantIds.length) return [];
    return (await rows<ConversationRow>(this.rpc, "goose_conversations_for", { p_ids: participantIds })).map(toConversation);
  }
  async closeConversation(id: string, byParticipantId: string) {
    await rows(this.rpc, "goose_conversation_close", { p_id: id, p_by: byParticipantId });
  }
  async closedBy(id: string) {
    return (await this.conversationRow(id))?.closed_by_participant_id ?? null;
  }

  // ── Messages ──
  async insertMessageIfAbsent(m: Message) {
    const r = await first<MessageRow>(this.rpc, "goose_message_insert", {
      p_row: {
        id: m.id, conversation_id: m.conversationId, sender_profile_id: ofKind(m.sender, "profile"), sender_guest_id: ofKind(m.sender, "guest"),
        body: m.body, client_nonce: m.clientNonce, created_at: m.createdAt,
      },
    });
    if (r) return { message: toMessage(r), created: true };
    const dup = await first<MessageRow>(this.rpc, "goose_message_by_nonce", { p_conversation: m.conversationId, p_nonce: m.clientNonce });
    if (!dup) throw new Error("message insert conflicted but none found");
    return { message: toMessage(dup), created: false };
  }
  async listMessages(conversationId: string) {
    return (await rows<MessageRow>(this.rpc, "goose_messages_of", { p_conversation: conversationId })).map(toMessage);
  }
  async setLastRead(conversationId: string, participantId: string, at: string) {
    await rows(this.rpc, "goose_read_set", { p_conversation: conversationId, p_participant: participantId, p_at: at });
  }
  async getLastRead(conversationId: string, participantId: string) {
    return iso(await scalar<string | null>(this.rpc, "goose_read_get", { p_conversation: conversationId, p_participant: participantId }));
  }
}
