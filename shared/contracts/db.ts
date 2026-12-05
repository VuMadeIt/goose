/**
 * Row shapes for the tables in supabase/migrations (spec §7).
 * Owner: Wajeeh (W2). Change only together with a migration.
 */
import { z } from "zod";
import { Id, Timestamp } from "./common";

const nullableId = Id.nullable();

export const Profile = z.object({
  id: Id,
  authUserId: nullableId,
  displayName: z.string().min(1),
  bio: z.string().default(""),
  interests: z.array(z.string()).default([]),
  goals: z.string().default(""),
  instagramHandle: z.string().nullable(),
  discoverable: z.boolean(),
  deliveryOptIn: z.boolean(),
  isFixture: z.boolean(),
  createdAt: Timestamp,
});
export type Profile = z.infer<typeof Profile>;

export const GuestSession = z.object({
  id: Id,
  verificationMethod: z.enum(["email_otp", "phone_otp"]),
  verifiedAt: Timestamp.nullable(),
  upgradedProfileId: nullableId,
  createdAt: Timestamp,
});
export type GuestSession = z.infer<typeof GuestSession>;

export const FriendshipStatus = z.enum(["pending", "accepted", "declined"]);
export const Friendship = z.object({
  id: Id,
  userA: Id,
  userB: Id,
  status: FriendshipStatus,
  requestedBy: Id,
  acceptedAt: Timestamp.nullable(),
});
export type Friendship = z.infer<typeof Friendship>;

export const ExternalProfile = z.object({
  id: Id,
  platform: z.enum(["instagram", "manual_import"]),
  externalId: z.string(),
  username: z.string(),
  publicBio: z.string().nullable(),
  interestTags: z.array(z.string()).default([]),
  fetchedAt: Timestamp,
});
export type ExternalProfile = z.infer<typeof ExternalProfile>;

export const SocialEdge = z.object({
  sourceExternalId: z.string(),
  targetExternalId: z.string(),
  relationshipType: z.enum(["follows", "mutual"]),
  provenance: z.enum(["hikerapi", "export", "manual", "fixture"]),
  observedAt: Timestamp,
});
export type SocialEdge = z.infer<typeof SocialEdge>;

export const BottleStatus = z.enum(["draft", "active", "expired", "withdrawn"]);
export const Bottle = z.object({
  id: Id,
  senderId: Id,
  body: z.string().min(1).max(2000),
  audienceDescription: z.string(),
  discoveryRunId: nullableId,
  createdAt: Timestamp,
  releasedAt: Timestamp.nullable(),
  expiresAt: Timestamp.nullable(),
  withdrawnAt: Timestamp.nullable(),
  status: BottleStatus,
});
export type Bottle = z.infer<typeof Bottle>;

export const DeliveryChannel = z.enum(["in_app", "forwarded"]);
export const DeliveryStatus = z.enum([
  "pending_forward",
  "link_issued",
  "sent",
  "opened",
  "replied",
  "passed",
  "declined",
  "expired",
]);
export type DeliveryStatus = z.infer<typeof DeliveryStatus>;
export const Delivery = z.object({
  id: Id,
  bottleId: Id,
  channel: DeliveryChannel,
  recipientProfileId: nullableId,
  recipientGuestId: nullableId,
  intermediaryProfileId: nullableId,
  forwardRequestId: nullableId,
  candidateRowId: nullableId,
  status: DeliveryStatus,
  createdAt: Timestamp,
  repliedAt: Timestamp.nullable(),
});
export type Delivery = z.infer<typeof Delivery>;

export const ForwardRequest = z.object({
  id: Id,
  bottleId: Id,
  intermediaryProfileId: nullableId,
  intermediaryExternalId: z.string().nullable(),
  status: z.enum(["pending", "accepted", "declined", "expired", "revoked"]),
  expiresAt: Timestamp,
  decidedAt: Timestamp.nullable(),
});
export type ForwardRequest = z.infer<typeof ForwardRequest>;

export const ShareLink = z.object({
  id: Id,
  kind: z.literal("recipient_invite"),
  bottleId: Id,
  deliveryId: Id,
  forwardRequestId: Id,
  createdByProfileId: Id,
  maxUses: z.number().int().positive(),
  useCount: z.number().int().nonnegative(),
  expiresAt: Timestamp,
  revokedAt: Timestamp.nullable(),
});
export type ShareLink = z.infer<typeof ShareLink>;

/** A conversation participant is a profile or a verified guest. */
export const Participant = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("profile"), id: Id }),
  z.object({ kind: z.literal("guest"), id: Id }),
]);
export type Participant = z.infer<typeof Participant>;

export const Conversation = z.object({
  id: Id,
  bottleId: Id,
  deliveryId: Id,
  participantA: Participant,
  participantB: Participant,
  createdAt: Timestamp,
});
export type Conversation = z.infer<typeof Conversation>;

export const Message = z.object({
  id: Id,
  conversationId: Id,
  sender: Participant,
  body: z.string().min(1).max(4000),
  clientNonce: z.string().min(1),
  createdAt: Timestamp,
});
export type Message = z.infer<typeof Message>;
