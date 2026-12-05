export type Platform = "instagram" | "tiktok" | "youtube" | "x" | "linkedin" | "threads" | "bluesky" | "facebook" | "github";

/** Normalized public profile. Unknown stays unknown (null), never guessed. */
export interface ProviderProfile {
  platform: Platform;
  externalId: string;
  username: string;
  fullName: string | null;
  bio: string | null;
  externalUrl: string | null;
  isPrivate: boolean;
}

export interface ProviderPage<T> {
  items: T[];
  nextCursor: string | null;
  /** False when the provider signalled a limited/truncated list. */
  complete: boolean;
}

export interface ProviderPost {
  id: string;
  caption: string | null;
  takenAt: string | null;
}

export type ProviderErrorKind = "private" | "not_found" | "rate_limited" | "unauthorized" | "unavailable" | "invalid_response";

export class ProviderError extends Error {
  constructor(
    readonly kind: ProviderErrorKind,
    message: string,
    readonly statusCode: number | null = null,
    /** Some providers bill 4xx responses; record it honestly. */
    readonly billable = false,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** Raw provider (one call = one request). Ranking never depends on which one is used. */
export interface SocialProvider {
  readonly name: "hikerapi" | "captapi" | "fixture" | "export";
  readonly isFixture: boolean;
  resolveProfile(handle: string): Promise<ProviderProfile>;
  getProfile(id: string): Promise<ProviderProfile>;
  getFollowersPage(id: string, cursor: string | null): Promise<ProviderPage<ProviderProfile>>;
  getFollowingPage(id: string, cursor: string | null): Promise<ProviderPage<ProviderProfile>>;
  getRecentPostsPage(id: string, cursor: string | null): Promise<ProviderPage<ProviderPost>>;
}
