import { z } from "zod";
import { ProviderError, type Platform, type ProviderPage, type ProviderPost, type ProviderProfile, type SocialProvider } from "./types";

const BASE_URL = "https://api.captapi.com";

/**
 * CaptAPI adapter (trial, see AGENTS.md "Privacy"). One instance reads one platform.
 * Endpoints and response shapes from CaptAPI's published OpenAPI spec (captapi.vercel.app/openapi.json).
 *
 * CaptAPI takes handles or profile URLs, not numeric ids, so `externalId` is the normalized handle
 * and `getProfile(id)` is the same call as `resolveProfile(handle)`.
 * Follower lists exist only for TikTok and GitHub; elsewhere those calls throw `unavailable`.
 * Website Contacts (/v1/website/contacts) is deliberately not wrapped: no harvesting contact details.
 */
interface PlatformSpec {
  profile: string;
  posts: string | null;
  followers: string | null;
  following: string | null;
  /** Response key of each list. */
  postsKey: string;
  followersKey: string;
  followingKey: string;
  /** GitHub takes `username`; everything else takes `url`. */
  param: "url" | "username";
  toUrl: (handle: string) => string;
  /** Allowed handle characters, checked before spending a credit. */
  handle: RegExp;
}

const SPECS: Record<Platform, PlatformSpec> = {
  instagram: {
    profile: "/v1/instagram/channel-details", posts: "/v1/instagram/channel-posts", followers: null, following: null,
    postsKey: "posts", followersKey: "", followingKey: "", param: "url",
    toUrl: (h) => `https://www.instagram.com/${h}/`, handle: /^[a-z0-9._]{1,30}$/i,
  },
  tiktok: {
    profile: "/v1/tiktok/channel-details", posts: "/v1/tiktok/channel-posts",
    followers: "/v1/tiktok/user-followers", following: "/v1/tiktok/user-followings",
    postsKey: "posts", followersKey: "followers", followingKey: "followings", param: "url",
    toUrl: (h) => `https://www.tiktok.com/@${h}`, handle: /^[a-z0-9._]{1,24}$/i,
  },
  youtube: {
    profile: "/v1/youtube/channel-details", posts: "/v1/youtube/channel-videos", followers: null, following: null,
    postsKey: "videos", followersKey: "", followingKey: "", param: "url",
    toUrl: (h) => `https://www.youtube.com/@${h}`, handle: /^[a-z0-9._-]{1,100}$/i,
  },
  x: {
    profile: "/v1/twitter/profile", posts: "/v1/twitter/user-tweets", followers: null, following: null,
    postsKey: "tweets", followersKey: "", followingKey: "", param: "url",
    toUrl: (h) => `https://x.com/${h}`, handle: /^[a-z0-9_]{1,15}$/i,
  },
  linkedin: {
    profile: "/v1/linkedin/profile", posts: null, followers: null, following: null,
    postsKey: "", followersKey: "", followingKey: "", param: "url",
    toUrl: (h) => `https://www.linkedin.com/in/${h}/`, handle: /^[a-z0-9-]{3,100}$/i,
  },
  threads: {
    profile: "/v1/threads/profile", posts: "/v1/threads/user-posts", followers: null, following: null,
    postsKey: "posts", followersKey: "", followingKey: "", param: "url",
    toUrl: (h) => `https://www.threads.net/@${h}`, handle: /^[a-z0-9._]{1,30}$/i,
  },
  bluesky: {
    profile: "/v1/bluesky/profile", posts: "/v1/bluesky/user-posts", followers: null, following: null,
    postsKey: "posts", followersKey: "", followingKey: "", param: "url",
    toUrl: (h) => `https://bsky.app/profile/${h}`, handle: /^[a-z0-9.-]{3,253}$/i,
  },
  facebook: {
    profile: "/v1/facebook/page-details", posts: "/v1/facebook/profile-posts", followers: null, following: null,
    postsKey: "posts", followersKey: "", followingKey: "", param: "url",
    toUrl: (h) => `https://www.facebook.com/${h}`, handle: /^[a-z0-9.]{5,50}$/i,
  },
  github: {
    profile: "/v1/github/user", posts: null, followers: "/v1/github/followers", following: "/v1/github/following",
    postsKey: "", followersKey: "followers", followingKey: "following", param: "username",
    toUrl: (h) => `https://github.com/${h}`, handle: /^[a-z0-9-]{1,39}$/i,
  },
};

export const CAPTAPI_PLATFORMS = Object.keys(SPECS) as Platform[];

/** The public profile URL for a handle on a supported platform. */
export const profileUrl = (platform: Platform, handle: string) => SPECS[platform].toUrl(handle);

const str = z.string().nullish().catch(null);
const Envelope = z.object({ success: z.literal(true), data: z.record(z.string(), z.unknown()) });
const ProfileData = z
  .object({
    username: str, login: str, handle: str,
    displayName: str, name: str,
    bio: str, headline: str, about: str, description: str,
    externalUrl: str, blog: str,
    links: z.array(z.object({ url: str }).passthrough()).nullish().catch(null),
    bioLinks: z.array(z.object({ url: str }).passthrough()).nullish().catch(null),
    private: z.boolean().nullish().catch(null), isPrivate: z.boolean().nullish().catch(null),
  })
  .passthrough();
const PostData = z
  .object({ id: str, url: str, uri: str, caption: str, text: str, title: str, description: str, publishedAt: str })
  .passthrough();

const clean = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

/** Credits CaptAPI charged for one call (from the X-Captapi-Credits header; 0 on a cache hit). */
export interface CaptApiUsage {
  path: string;
  credits: number | null;
  cacheHit: boolean;
}

export interface CaptApiOptions {
  apiKey: string;
  platform: Platform;
  baseUrl?: string;
  timeoutMs?: number;
  /** Ask CaptAPI for its 24h response cache (free on a hit). Default true, to save credits. */
  useCache?: boolean;
  /** Items per list page. */
  pageSize?: number;
  onUsage?: (u: CaptApiUsage) => void;
  fetchImpl?: typeof fetch;
}

export class CaptApiProvider implements SocialProvider {
  readonly name = "captapi" as const;
  readonly isFixture = false;
  readonly platform: Platform;
  private readonly spec: PlatformSpec;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: CaptApiOptions) {
    if (!opts.apiKey) throw new ProviderError("unauthorized", "CAPTAPI_KEY is not set");
    this.platform = opts.platform;
    this.spec = SPECS[opts.platform];
    if (!this.spec) throw new ProviderError("unavailable", `CaptAPI does not support ${opts.platform}`);
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  /** Normalizes "@Name", "name" or a profile URL to the bare handle; throws before spending a credit. */
  normalizeHandle(raw: string): string {
    let h = raw.trim();
    try {
      if (/^https?:\/\//i.test(h)) h = new URL(h).pathname.split("/").filter(Boolean).pop() ?? "";
    } catch {
      h = "";
    }
    h = h.replace(/^@/, "");
    if (!this.spec.handle.test(h)) throw new ProviderError("not_found", `Invalid ${this.platform} handle`);
    return h;
  }

  async resolveProfile(handle: string): Promise<ProviderProfile> {
    const h = this.normalizeHandle(handle);
    const data = await this.get(this.spec.profile, this.target(h));
    return this.toProfile(data, h);
  }

  getProfile(id: string): Promise<ProviderProfile> {
    return this.resolveProfile(id);
  }

  getFollowersPage(id: string, cursor: string | null) {
    return this.userPage(this.spec.followers, this.spec.followersKey, id, cursor);
  }

  getFollowingPage(id: string, cursor: string | null) {
    return this.userPage(this.spec.following, this.spec.followingKey, id, cursor);
  }

  async getRecentPostsPage(id: string, cursor: string | null): Promise<ProviderPage<ProviderPost>> {
    if (!this.spec.posts) throw new ProviderError("unavailable", `CaptAPI has no posts endpoint for ${this.platform}`);
    const h = this.normalizeHandle(id);
    const data = await this.get(this.spec.posts, { ...this.target(h), ...this.paging(cursor) });
    const items = z.array(z.unknown()).catch([]).parse(data[this.spec.postsKey]).flatMap((raw) => {
      const p = PostData.safeParse(raw);
      if (!p.success) return [];
      const id = p.data.id ?? p.data.url ?? p.data.uri;
      if (!id) return [];
      return [{ id, caption: clean(p.data.caption ?? p.data.text ?? p.data.title ?? p.data.description), takenAt: p.data.publishedAt ?? null }];
    });
    return { items, ...this.next(data) };
  }

  private async userPage(path: string | null, key: string, id: string, cursor: string | null): Promise<ProviderPage<ProviderProfile>> {
    if (!path) throw new ProviderError("unavailable", `CaptAPI has no follower lists for ${this.platform}`);
    const h = this.normalizeHandle(id);
    const data = await this.get(path, { ...this.target(h), ...this.paging(cursor) });
    const items = z.array(z.unknown()).catch([]).parse(data[key]).flatMap((raw) => {
      const u = ProfileData.safeParse(raw);
      if (!u.success) return [];
      const handle = u.data.username ?? u.data.login ?? u.data.handle;
      return handle ? [this.toProfile(raw as Record<string, unknown>, handle)] : [];
    });
    return { items, ...this.next(data) };
  }

  private toProfile(raw: Record<string, unknown>, handle: string): ProviderProfile {
    const d = ProfileData.parse(raw);
    const username = d.username ?? d.login ?? d.handle ?? handle;
    // LinkedIn has a headline and an optional about; join them so matching sees both.
    const bio = clean([d.bio ?? d.headline, d.about].filter(Boolean).join("\n")) ?? clean(d.description);
    return {
      platform: this.platform,
      externalId: username,
      username,
      fullName: clean(d.displayName ?? d.name),
      bio,
      externalUrl: clean(d.externalUrl ?? d.blog ?? d.links?.[0]?.url ?? d.bioLinks?.[0]?.url),
      isPrivate: Boolean(d.private ?? d.isPrivate),
    };
  }

  private target(handle: string): Record<string, string> {
    return this.spec.param === "username" ? { username: handle } : { url: this.spec.toUrl(handle) };
  }

  private paging(cursor: string | null): Record<string, string> {
    const p: Record<string, string> = { limit: String(this.opts.pageSize ?? 25) };
    if (cursor) p.cursor = cursor;
    return p;
  }

  private next(data: Record<string, unknown>) {
    const cursor = typeof data.nextCursor === "string" && data.nextCursor ? data.nextCursor : null;
    // An approximate total or a capped list is a partial list, never a complete one.
    return { nextCursor: cursor, complete: data.totalIsApproximate !== true };
  }

  private async get(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
    const url = new URL(path, this.opts.baseUrl ?? BASE_URL);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    if (this.opts.useCache ?? true) url.searchParams.set("cache", "true");
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        headers: { authorization: `Bearer ${this.opts.apiKey}`, accept: "application/json" },
        // Measured 20-30 s for a fresh TikTok call (2026-12-05), so the default is generous.
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 45_000),
      });
    } catch (e) {
      throw new ProviderError("unavailable", `CaptAPI request failed: ${(e as Error).name}`);
    }
    const credits = Number(res.headers.get("x-captapi-credits"));
    this.opts.onUsage?.({
      path,
      credits: Number.isFinite(credits) && res.headers.has("x-captapi-credits") ? credits : null,
      // The header is "1"/"0" in practice; accept "HIT" too.
      cacheHit: /^(1|true|hit)$/i.test(res.headers.get("x-captapi-cache")?.trim() ?? ""),
    });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      if (res.ok) throw new ProviderError("invalid_response", "CaptAPI returned non-JSON", res.status);
    }
    // CaptAPI documents that failed requests are never charged, so errors are not billable.
    if (!res.ok) throw this.error(res.status, body);
    const env = Envelope.safeParse(body);
    if (!env.success) throw new ProviderError("invalid_response", "Unexpected CaptAPI response shape", res.status);
    return env.data.data;
  }

  private error(status: number, body: unknown): ProviderError {
    const code = z.object({ error: z.object({ code: z.string() }).passthrough() }).passthrough().safeParse(body);
    const c = code.success ? code.data.error.code : "";
    if (c === "login_wall" || /private/i.test(c)) return new ProviderError("private", `CaptAPI ${status} ${c}`, status);
    if (status === 401 || status === 402 || status === 403) return new ProviderError("unauthorized", `CaptAPI ${status}${c ? ` ${c}` : ""}`, status);
    if (status === 404 || status === 400 || status === 422) return new ProviderError("not_found", `CaptAPI ${status}${c ? ` ${c}` : ""}`, status);
    if (status === 429) return new ProviderError("rate_limited", "CaptAPI 429", status);
    return new ProviderError("unavailable", `CaptAPI ${status}${c ? ` ${c}` : ""}`, status);
  }
}

/** A CaptAPI provider for one platform when `CAPTAPI_KEY` is set, otherwise null. Not wired into discovery yet. */
export function captApiFromEnv(platform: Platform, env: Record<string, string | undefined> = process.env, opts: Partial<CaptApiOptions> = {}) {
  const apiKey = env.CAPTAPI_KEY?.trim();
  return apiKey ? new CaptApiProvider({ ...opts, apiKey, platform }) : null;
}

/** Which supported platform a profile URL points at, and its handle; null for anything else. */
export function platformFromUrl(raw: string): { platform: Platform; handle: string } | null {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.)/, "");
  const parts = u.pathname.split("/").filter(Boolean);
  const first = parts[0] ?? "";
  const at = (s: string) => (s.startsWith("@") ? s.slice(1) : null);
  let hit: { platform: Platform; handle: string | null } | null = null;
  if (host === "tiktok.com") hit = { platform: "tiktok", handle: at(first) };
  else if (host === "youtube.com") hit = { platform: "youtube", handle: at(first) };
  else if (host === "x.com" || host === "twitter.com") hit = { platform: "x", handle: first };
  else if (host === "linkedin.com") hit = { platform: "linkedin", handle: first === "in" ? (parts[1] ?? null) : null };
  else if (host === "threads.net" || host === "threads.com") hit = { platform: "threads", handle: at(first) };
  else if (host === "bsky.app") hit = { platform: "bluesky", handle: first === "profile" ? (parts[1] ?? null) : null };
  else if (host === "facebook.com") hit = { platform: "facebook", handle: first };
  else if (host === "github.com") hit = { platform: "github", handle: parts.length === 1 ? first : null };
  else if (host === "instagram.com") hit = { platform: "instagram", handle: parts.length === 1 ? first : null };
  if (!hit?.handle) return null;
  // Site pages, not people.
  if (/^(home|search|explore|hashtag|share|watch|intent|i|p|reel|reels|stories|groups|pages|login|settings)$/i.test(hit.handle)) return null;
  return SPECS[hit.platform].handle.test(hit.handle) ? { platform: hit.platform, handle: hit.handle } : null;
}

export const isLinktreeUrl = (raw: string) => /^(https?:\/\/)?(www\.)?linktr\.ee\/[A-Za-z0-9._]+\/?$/i.test(raw.trim());

/**
 * The profile URLs on a Linktree page (1 credit). Only the person's own listed social accounts and
 * links; the page's email field is ignored.
 */
export async function linktreeLinks(url: string, opts: Pick<CaptApiOptions, "apiKey" | "baseUrl" | "timeoutMs" | "onUsage" | "fetchImpl" | "useCache">): Promise<string[]> {
  if (!isLinktreeUrl(url)) throw new ProviderError("not_found", "Not a Linktree page");
  const target = new URL("/v1/linktree/page", opts.baseUrl ?? BASE_URL);
  target.searchParams.set("url", url.trim());
  if (opts.useCache ?? true) target.searchParams.set("cache", "true");
  let res: Response;
  try {
    res = await (opts.fetchImpl ?? fetch)(target, {
      headers: { authorization: `Bearer ${opts.apiKey}`, accept: "application/json" },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 45_000),
    });
  } catch (e) {
    throw new ProviderError("unavailable", `CaptAPI request failed: ${(e as Error).name}`);
  }
  const credits = Number(res.headers.get("x-captapi-credits"));
  opts.onUsage?.({ path: "/v1/linktree/page", credits: res.headers.has("x-captapi-credits") && Number.isFinite(credits) ? credits : null, cacheHit: /^(1|true|hit)$/i.test(res.headers.get("x-captapi-cache")?.trim() ?? "") });
  if (!res.ok) throw new ProviderError(res.status === 404 ? "not_found" : "unavailable", `CaptAPI ${res.status}`, res.status);
  const body = Envelope.safeParse(await res.json().catch(() => null));
  if (!body.success) throw new ProviderError("invalid_response", "Unexpected CaptAPI response shape", res.status);
  const d = z
    .object({
      socials: z.array(z.object({ url: str }).passthrough()).nullish().catch(null),
      links: z.array(z.object({ url: str }).passthrough()).nullish().catch(null),
      socialAccounts: z.record(z.string(), z.string().nullish()).nullish().catch(null),
    })
    .passthrough()
    .parse(body.data.data);
  const urls = [...(d.socials ?? []).map((s) => s.url), ...Object.values(d.socialAccounts ?? {}), ...(d.links ?? []).map((l) => l.url)];
  return [...new Set(urls.filter((x): x is string => !!x))];
}
