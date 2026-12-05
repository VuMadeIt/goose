/** J2 error details that other lanes branch on (W2's release maps them to sender-facing copy). */
import { asServiceError, fail } from "@/server/auth/errors";

/** `ServiceError.reason` when a release selects candidates discovery never saved. Retrying can't fix it. */
export const CANDIDATES_NOT_SAVED = "candidates_not_saved";
export const isUnsavedCandidatesError = (e: unknown) => asServiceError(e)?.reason === CANDIDATES_NOT_SAVED;
export const failUnsavedCandidates = (): never =>
  fail("conflict", "These suggestions weren't saved by discovery, so the goose can't deliver them. Search again, then release.", CANDIDATES_NOT_SAVED);
