/**
 * Service interfaces shared by all lanes. Real adapters and fixture fakes both
 * implement these, so UI code never changes when an adapter is swapped.
 */
import { z } from "zod";
import { Id, Timestamp } from "./common";
import type { Bottle, Delivery, ForwardRequest, Message, Conversation, ExternalProfile } from "./db";
import type { Candidate, DiscoveryGoal, DiscoveryResult } from "./discovery";
import type { GooseEvent, GooseEventType } from "./events";

/** Who is calling. Production adapters build it from a verified session; dev routes use a fixture context. */
export type Actor =
  | { kind: "profile"; profileId: Id }
  | { kind: "guest"; guestId: Id };

export type Unsubscribe = () => void;

// ── Events ──────────────────────────────────────────────────────────────────
export interface EventStream {
  /** Replays events after `afterSeq` (for reconnects), then streams new ones. */
  subscribe(
    actor: Actor,
    filter: { runId?: Id; bottleId?: Id; types?: GooseEventType[]; afterSeq?: number },
    onEvent: (event: GooseEvent) => void,
  ): Unsubscribe;
}

// ── Discovery (owner: Lucas, L1/L2) ─────────────────────────────────────────
export interface DiscoveryService {
  /** Local search first; runs the swarm only if strong matches < threshold. Progress arrives as discovery.* events. */
  search(actor: Actor, input: DiscoveryGoal): Promise<{ runId: Id }>;
  getResults(actor: Actor, runId: Id): Promise<DiscoveryResult>;
  cancel(actor: Actor, runId: Id): Promise<void>;
}

// ── Bottles (owner: Wajeeh, W2) ─────────────────────────────────────────────
export const ApprovedDraft = z.object({
  body: z.string().min(1).max(2000),
  audienceDescription: z.string().min(1),
  discoveryRunId: Id.nullable(),
});
export type ApprovedDraft = z.infer<typeof ApprovedDraft>;

export const ReleaseInput = z.object({
  draft: ApprovedDraft,
  selectedCandidateRowIds: z.array(Id).max(5),
  expiresAt: Timestamp,
  idempotencyKey: z.string().min(8),
});
export type ReleaseInput = z.infer<typeof ReleaseInput>;

export interface BottleService {
  /** Validates candidate paths server-side and calls DeliveryService.createDeliveries. */
  release(actor: Actor, input: ReleaseInput): Promise<{ bottleId: Id; status: Bottle["status"] }>;
  withdraw(actor: Actor, bottleId: Id): Promise<void>;
  get(actor: Actor, bottleId: Id): Promise<Bottle>;
  listMine(actor: Actor): Promise<Bottle[]>;
}

// ── Delivery, forwarding and messaging (owner: James, J2) ───────────────────
export type ForwardRequestView = {
  request: ForwardRequest;
  senderFirstName: string;
  messageBody: string;
  /** Suggested people from the intermediary's own network; may be empty. */
  suggestions: Array<{ candidateRowId: Id; label: string }>;
};

export type IssuedInvite = { deliveryId: Id; url: string; inviteText: string; expiresAt: string };

export type InviteView = {
  forwarderFirstName: string;
  senderLabel: string;
  messageBody: string;
  expiresAt: string;
  canReply: boolean;
};

export interface DeliveryService {
  /** Called by BottleService.release. In-app deliveries for eligible profiles; forward requests for external candidates. */
  createDeliveries(bottleId: Id, candidates: Candidate[]): Promise<Delivery[]>;
  getForwardRequest(actor: Actor, token: string): Promise<ForwardRequestView>;
  acceptForward(
    actor: Actor,
    token: string,
    recipients: Array<{ candidateRowId: Id | null; confirmedKnown: true; label: string }>,
  ): Promise<IssuedInvite[]>;
  declineForward(actor: Actor, token: string): Promise<void>;
  viewInvite(token: string): Promise<InviteView>;
  /** Needs a verified guest session or profile. */
  redeemInvite(actor: Actor, token: string): Promise<{ deliveryId: Id }>;
  /** First reply: atomically creates the conversation and emits reply.received. */
  reply(actor: Actor, deliveryId: Id, text: string, clientNonce: string): Promise<{ conversationId: Id }>;
  pass(actor: Actor, deliveryId: Id): Promise<void>;
}

export interface MessagingService {
  listConversations(actor: Actor): Promise<Array<Conversation & { unread: number; lastMessage: Message | null }>>;
  listMessages(actor: Actor, conversationId: Id): Promise<Message[]>;
  send(actor: Actor, conversationId: Id, body: string, clientNonce: string): Promise<Message>;
}

// ── External provider (owner: Lucas, L1) ────────────────────────────────────
export type ProviderPage<T> = {
  items: T[];
  nextCursor: string | null;
  complete: boolean;
  limitations: string[];
  usage: { requests: number; billable: number };
};

export interface ProviderService {
  resolveProfile(handle: string): Promise<ExternalProfile | null>;
  getProfile(externalId: string): Promise<ExternalProfile | null>;
  getFollowersPage(externalId: string, cursor: string | null): Promise<ProviderPage<{ externalId: string; username: string }>>;
  getFollowingPage(externalId: string, cursor: string | null): Promise<ProviderPage<{ externalId: string; username: string }>>;
  getRecentPostsPage(externalId: string, cursor: string | null): Promise<ProviderPage<{ caption: string; takenAt: string }>>;
}
