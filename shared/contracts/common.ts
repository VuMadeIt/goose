import { z } from "zod";

/** Ids are strings everywhere (uuid in the DB, readable slugs in fixtures). */
export const Id = z.string().min(1);
export type Id = z.infer<typeof Id>;

/** ISO-8601 UTC timestamp produced by the server. */
export const Timestamp = z.iso.datetime();
export type Timestamp = z.infer<typeof Timestamp>;

/**
 * Hard upper limits from AGENTS.md. Config may lower these, never raise them
 * without a human decision. Import these instead of hard-coding numbers.
 */
export const DISCOVERY_LIMITS = {
  strongMatchThreshold: 3,
  maxResults: 5,
  maxIntermediaries: 3,
  maxEdges: 2,
  firstDegreeBioLookups: 30,
  secondDegreeBioLookups: 60,
  mediaPages: 45,
  interestSignalPages: 5,
  linkedPageReads: 5,
  providerRequestsPerRun: 500,
  deadlineMs: 60_000,
  toolRoundsPerWorker: 6,
  cacheTtlMs: 24 * 60 * 60 * 1000,
} as const;

export const EXPIRY_PRESETS_HOURS = [1, 6, 24, 48] as const;
export const DEFAULT_EXPIRY_HOURS = 24;

export const DEFAULT_FANOUT = { min: 3, max: 5 } as const;
