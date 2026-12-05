/**
 * Service errors shared by J1/J2 server code. Route handlers turn them into
 * JSON responses with `errorResponse`. Codes match the fixture `GooseError`
 * so fakes and real adapters fail the same way.
 */
export type ErrorCode = "unauthenticated" | "forbidden" | "not_found" | "expired" | "conflict" | "invalid" | "rate_limited";

const STATUS: Record<ErrorCode, number> = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  expired: 410,
  conflict: 409,
  invalid: 400,
  rate_limited: 429,
};

export class ServiceError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ServiceError";
  }
  get status() {
    return STATUS[this.code];
  }
}

/** Accepts ServiceError and anything shaped like it (e.g. the fixture GooseError). */
export function asServiceError(e: unknown): ServiceError | null {
  if (e instanceof ServiceError) return e;
  if (e && typeof e === "object" && "code" in e && typeof (e as { code: unknown }).code === "string" && (e as { code: string }).code in STATUS) {
    return new ServiceError((e as { code: ErrorCode }).code, (e as unknown as Error).message ?? "error");
  }
  return null;
}

export const fail = (code: ErrorCode, message: string): never => {
  throw new ServiceError(code, message);
};
