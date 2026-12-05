/**
 * Discovery contracts (spec §5). Owner: Lucas (L1/L2).
 * Scores are heuristic ranking scores in [0, 1], never probabilities.
 */
import { z } from "zod";
import { DISCOVERY_LIMITS, Id, Timestamp } from "./common";

export const AudienceSpec = z.object({
  description: z.string().min(1),
  tags: z.array(z.string()),
  intent: z.enum(["understand", "build_with", "learn_from", "meet", "other"]),
  directFriendsOnly: z.boolean().default(false),
  /**
   * How many people the sender is looking for ("someone" → 1, "a group" → 4). Discovery stops at
   * this many strong matches and only runs the swarm for the gap. Omitted → the default threshold.
   */
  wantedCount: z.number().int().min(1).max(DISCOVERY_LIMITS.maxResults).optional(),
});
export type AudienceSpec = z.infer<typeof AudienceSpec>;

export const DiscoveryGoal = z.object({
  goal: z.string().min(1),
  audience: AudienceSpec,
});
export type DiscoveryGoal = z.infer<typeof DiscoveryGoal>;

/** Who a candidate is: a Goose profile or an external (not-registered) profile. */
export const CandidateRef = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("profile"), profileId: Id }),
  z.object({ kind: z.literal("external"), platform: z.string(), externalId: z.string() }),
]);
export type CandidateRef = z.infer<typeof CandidateRef>;

/** One hop through an intermediary. At most one intermediary: sender → intermediary → candidate. */
export const CandidatePath = z.object({
  intermediary: CandidateRef,
  edgeKind: z.enum(["friendship", "observed_mutual"]),
  verified: z.boolean(),
});
export type CandidatePath = z.infer<typeof CandidatePath>;

export const Evidence = z.object({
  sourceType: z.enum(["profile_interests", "bio", "caption", "linked_page", "interest_signal", "fixture"]),
  sourceRef: z.string(),
  excerptOrSummary: z.string().max(500),
  observedAt: Timestamp,
});
export type Evidence = z.infer<typeof Evidence>;

export const Candidate = z.object({
  candidateRowId: Id,
  ref: CandidateRef,
  /** Privacy-safe label for the sender's UI, e.g. "A student in game design". Never a raw external username. */
  displayLabel: z.string(),
  paths: z.array(CandidatePath).min(1),
  evidence: z.array(Evidence),
  relevance: z.number().min(0).max(1),
  routeStrength: z.number().min(0).max(1),
  confidence: z.number().min(0).max(1),
  isStrong: z.boolean(),
  missingSignals: z.array(z.string()).default([]),
  /** Built from real tags and edges, e.g. "Shares your interest in indie games; connected through Jamie." */
  explanation: z.string(),
  deliveryChannel: z.enum(["in_app", "forwarded"]),
});
export type Candidate = z.infer<typeof Candidate>;

export const DiscoverySource = z.enum(["local", "hybrid", "external", "fixture"]);

export const DiscoveryUsage = z.object({
  providerRequests: z.number().int().nonnegative(),
  modelCalls: z.number().int().nonnegative(),
  workers: z.number().int().min(0).max(3),
  elapsedMs: z.number().nonnegative(),
});

export const DiscoveryResult = z.object({
  runId: Id,
  status: z.enum(["running", "completed", "partial", "empty", "cancelled", "failed"]),
  source: DiscoverySource,
  candidates: z.array(Candidate).max(5),
  strongMatchCount: z.number().int().nonnegative(),
  fallbackUsed: z.boolean(),
  limitations: z.array(z.string()),
  usage: DiscoveryUsage,
});
export type DiscoveryResult = z.infer<typeof DiscoveryResult>;

/** What a runtime research worker returns (spec §5.2). The backend re-verifies all of it. */
export const WorkerFindings = z.object({
  runId: Id,
  workerId: Id,
  intermediaryId: z.string(),
  status: z.enum(["completed", "insufficient_evidence", "failed", "timed_out"]),
  candidates: z.array(
    z.object({
      candidateId: z.string(),
      observedPathIds: z.array(z.string()),
      evidence: z.array(Evidence),
      relevance: z.number().min(0).max(1),
      routeStrength: z.number().min(0).max(1),
      confidence: z.number().min(0).max(1),
      missingSignals: z.array(z.string()),
    }),
  ),
  limitations: z.array(z.string()),
});
export type WorkerFindings = z.infer<typeof WorkerFindings>;
