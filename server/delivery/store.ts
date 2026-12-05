/**
 * Delivery and messaging storage (J2). The in-memory store backs dev and tests
 * until the Supabase adapter lands. Each method maps to one statement or one
 * transaction against the init schema, and enforces the same constraints:
 *   - deliveries unique per (bottle, recipient profile) and (bottle, candidate row)
 *   - share links: use_count <= max_uses, claimed in one conditional update
 *   - one conversation per delivery (insert-if-absent)
 *   - messages unique per (conversation, client_nonce)
 * Raw tokens are never stored; only SHA-256 hashes.
 */
import type { Bottle, Conversation, Delivery, ForwardRequest, Message, ShareLink } from "@/shared/contracts";
import { fail } from "@/server/auth/errors";

/** Read access to bottles (owned by W2's BottleService). */
export interface BottleReader {
  get(bottleId: string): Promise<Bottle | null>;
}

export type Suggestion = { candidateRowId: string; label: string };

export type ForwardRequestRecord = ForwardRequest & {
  tokenHash: string;
  createdAt: string;
  /** Suggested recipients from the intermediary's own network, with labels meant for the intermediary. */
  suggestions: Suggestion[];
};

export type DeliveryRecord = Delivery & {
  /** Intermediary's own note for a forwarded recipient. Shown to the intermediary only, never the sender. */
  recipientLabel: string | null;
};

export type ShareLinkRecord = ShareLink & {
  tokenHash: string;
  redeemedAt: string | null;
  redeemedByGuestId: string | null;
  redeemedByProfileId: string | null;
};

export type Redeemer = { kind: "guest"; id: string } | { kind: "profile"; id: string };
export type ClaimResult = "claimed" | "already_yours" | "used_up" | "revoked" | "expired" | "not_found";

export interface DeliveryStore {
  insertDelivery(d: DeliveryRecord): Promise<DeliveryRecord>;
  getDelivery(id: string): Promise<DeliveryRecord | null>;
  updateDelivery(id: string, patch: Partial<Omit<DeliveryRecord, "id" | "bottleId">>): Promise<DeliveryRecord>;
  listDeliveries(f: { bottleId?: string; recipientProfileId?: string; recipientGuestIds?: string[]; forwardRequestId?: string }): Promise<DeliveryRecord[]>;
  /** Which of these candidate row ids have no saved `discovery_candidates` row. */
  missingCandidateRows(candidateRowIds: string[]): Promise<string[]>;

  insertForwardRequest(fr: ForwardRequestRecord): Promise<ForwardRequestRecord>;
  getForwardRequest(id: string): Promise<ForwardRequestRecord | null>;
  findForwardRequestByTokenHash(hash: string): Promise<ForwardRequestRecord | null>;
  updateForwardRequest(id: string, patch: Partial<Omit<ForwardRequestRecord, "id" | "bottleId">>): Promise<ForwardRequestRecord>;
  listForwardRequests(f: { bottleId?: string; intermediaryProfileId?: string }): Promise<ForwardRequestRecord[]>;

  insertShareLink(l: ShareLinkRecord): Promise<ShareLinkRecord>;
  findShareLinkByTokenHash(hash: string): Promise<ShareLinkRecord | null>;
  listShareLinks(f: { bottleId?: string; forwardRequestId?: string }): Promise<ShareLinkRecord[]>;
  revokeShareLink(id: string, at: string): Promise<void>;
  /** Atomic: checks revocation, expiry and use limit, then increments use_count. */
  claimShareLink(id: string, by: Redeemer, now: Date): Promise<ClaimResult>;

  insertConversationIfAbsent(c: Conversation): Promise<{ conversation: Conversation; created: boolean }>;
  getConversation(id: string): Promise<Conversation | null>;
  findConversationByDelivery(deliveryId: string): Promise<Conversation | null>;
  listConversationsFor(participantIds: string[]): Promise<Conversation[]>;
  closeConversation(id: string, byParticipantId: string): Promise<void>;
  closedBy(id: string): Promise<string | null>;

  insertMessageIfAbsent(m: Message): Promise<{ message: Message; created: boolean }>;
  listMessages(conversationId: string): Promise<Message[]>;
  setLastRead(conversationId: string, participantId: string, at: string): Promise<void>;
  getLastRead(conversationId: string, participantId: string): Promise<string | null>;
}

export class InMemoryDeliveryStore implements DeliveryStore {
  /**
   * In-memory storage has no discovery tables. Null (the default, used by dev fixtures) treats every
   * candidate as saved; tests pass the saved ids to exercise the unsaved-candidate path.
   */
  constructor(private savedCandidateRows: Set<string> | null = null) {}

  async missingCandidateRows(ids: string[]) {
    const saved = this.savedCandidateRows;
    return saved ? ids.filter((id) => !saved.has(id)) : [];
  }

  private deliveries = new Map<string, DeliveryRecord>();
  private forwardRequests = new Map<string, ForwardRequestRecord>();
  private links = new Map<string, ShareLinkRecord>();
  private conversations = new Map<string, Conversation>();
  private closed = new Map<string, string>();
  private messages = new Map<string, Message[]>();
  private lastRead = new Map<string, string>();

  async insertDelivery(d: DeliveryRecord) {
    for (const x of this.deliveries.values()) {
      if (x.bottleId !== d.bottleId) continue;
      if (d.recipientProfileId && x.recipientProfileId === d.recipientProfileId) fail("conflict", "already delivered to this person");
      if (d.candidateRowId && x.candidateRowId === d.candidateRowId) fail("conflict", "candidate already has a delivery");
    }
    this.deliveries.set(d.id, d);
    return d;
  }
  async getDelivery(id: string) {
    return this.deliveries.get(id) ?? null;
  }
  async updateDelivery(id: string, patch: Partial<DeliveryRecord>) {
    const d = this.deliveries.get(id);
    if (!d) return fail("not_found", "delivery not found");
    if (patch.recipientProfileId) {
      for (const x of this.deliveries.values()) {
        if (x.id !== id && x.bottleId === d.bottleId && x.recipientProfileId === patch.recipientProfileId) fail("conflict", "already delivered to this person");
      }
    }
    const next = { ...d, ...patch, id: d.id, bottleId: d.bottleId };
    this.deliveries.set(id, next);
    return next;
  }
  async listDeliveries(f: { bottleId?: string; recipientProfileId?: string; recipientGuestIds?: string[]; forwardRequestId?: string }) {
    return [...this.deliveries.values()].filter(
      (d) =>
        (!f.bottleId || d.bottleId === f.bottleId) &&
        (!f.recipientProfileId || d.recipientProfileId === f.recipientProfileId) &&
        (!f.recipientGuestIds || (d.recipientGuestId !== null && f.recipientGuestIds.includes(d.recipientGuestId))) &&
        (!f.forwardRequestId || d.forwardRequestId === f.forwardRequestId),
    );
  }

  async insertForwardRequest(fr: ForwardRequestRecord) {
    if ([...this.forwardRequests.values()].some((x) => x.tokenHash === fr.tokenHash)) fail("conflict", "token collision");
    this.forwardRequests.set(fr.id, fr);
    return fr;
  }
  async getForwardRequest(id: string) {
    return this.forwardRequests.get(id) ?? null;
  }
  async findForwardRequestByTokenHash(hash: string) {
    return [...this.forwardRequests.values()].find((x) => x.tokenHash === hash) ?? null;
  }
  async updateForwardRequest(id: string, patch: Partial<ForwardRequestRecord>) {
    const fr = this.forwardRequests.get(id);
    if (!fr) return fail("not_found", "forward request not found");
    const next = { ...fr, ...patch, id: fr.id, bottleId: fr.bottleId };
    this.forwardRequests.set(id, next);
    return next;
  }
  async listForwardRequests(f: { bottleId?: string; intermediaryProfileId?: string }) {
    return [...this.forwardRequests.values()].filter(
      (x) => (!f.bottleId || x.bottleId === f.bottleId) && (!f.intermediaryProfileId || x.intermediaryProfileId === f.intermediaryProfileId),
    );
  }

  async insertShareLink(l: ShareLinkRecord) {
    if ([...this.links.values()].some((x) => x.deliveryId === l.deliveryId)) fail("conflict", "this recipient already has a link");
    this.links.set(l.id, l);
    return l;
  }
  async findShareLinkByTokenHash(hash: string) {
    return [...this.links.values()].find((x) => x.tokenHash === hash) ?? null;
  }
  async listShareLinks(f: { bottleId?: string; forwardRequestId?: string }) {
    return [...this.links.values()].filter((x) => (!f.bottleId || x.bottleId === f.bottleId) && (!f.forwardRequestId || x.forwardRequestId === f.forwardRequestId));
  }
  async revokeShareLink(id: string, at: string) {
    const l = this.links.get(id);
    if (l && !l.revokedAt) this.links.set(id, { ...l, revokedAt: at });
  }
  async claimShareLink(id: string, by: Redeemer, now: Date): Promise<ClaimResult> {
    const l = this.links.get(id);
    if (!l) return "not_found";
    const mine = by.kind === "guest" ? l.redeemedByGuestId === by.id : l.redeemedByProfileId === by.id;
    if (mine) return "already_yours";
    if (l.revokedAt) return "revoked";
    if (now >= new Date(l.expiresAt)) return "expired";
    if (l.useCount >= l.maxUses) return "used_up";
    this.links.set(id, {
      ...l,
      useCount: l.useCount + 1,
      redeemedAt: now.toISOString(),
      redeemedByGuestId: by.kind === "guest" ? by.id : null,
      redeemedByProfileId: by.kind === "profile" ? by.id : null,
    });
    return "claimed";
  }

  async insertConversationIfAbsent(c: Conversation) {
    const existing = await this.findConversationByDelivery(c.deliveryId);
    if (existing) return { conversation: existing, created: false };
    this.conversations.set(c.id, c);
    return { conversation: c, created: true };
  }
  async getConversation(id: string) {
    return this.conversations.get(id) ?? null;
  }
  async findConversationByDelivery(deliveryId: string) {
    return [...this.conversations.values()].find((c) => c.deliveryId === deliveryId) ?? null;
  }
  async listConversationsFor(participantIds: string[]) {
    return [...this.conversations.values()].filter((c) => participantIds.includes(c.participantA.id) || participantIds.includes(c.participantB.id));
  }
  async closeConversation(id: string, by: string) {
    if (!this.closed.has(id)) this.closed.set(id, by);
  }
  async closedBy(id: string) {
    return this.closed.get(id) ?? null;
  }

  async insertMessageIfAbsent(m: Message) {
    const list = this.messages.get(m.conversationId) ?? [];
    const dup = list.find((x) => x.clientNonce === m.clientNonce);
    if (dup) return { message: dup, created: false };
    this.messages.set(m.conversationId, [...list, m]);
    return { message: m, created: true };
  }
  async listMessages(conversationId: string) {
    return [...(this.messages.get(conversationId) ?? [])];
  }
  async setLastRead(conversationId: string, participantId: string, at: string) {
    this.lastRead.set(`${conversationId}|${participantId}`, at);
  }
  async getLastRead(conversationId: string, participantId: string) {
    return this.lastRead.get(`${conversationId}|${participantId}`) ?? null;
  }
}

/** Dev/test bottle source. W2's BottleService replaces it behind `BottleReader`. */
export class InMemoryBottleReader implements BottleReader {
  private rows = new Map<string, Bottle>();
  put(b: Bottle) {
    this.rows.set(b.id, b);
  }
  async get(id: string) {
    return this.rows.get(id) ?? null;
  }
}
