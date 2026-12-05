import { z } from "zod";
import { ProviderError, type ProviderPage, type ProviderPost, type ProviderProfile, type SocialProvider } from "./types";

const BASE_URL = "https://api.hikerapi.com";

const UserShort = z
  .object({
    pk: z.union([z.string(), z.number()]).transform(String),
    username: z.string(),
    full_name: z.string().nullish(),
    is_private: z.boolean().nullish(),
  })
  .passthrough();

const User = UserShort.extend({
  biography: z.string().nullish(),
  external_url: z.string().nullish(),
});

const Page = z.object({
  response: z.record(z.string(), z.unknown()),
  next_page_id: z.string().nullish(),
});

const Media = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    taken_at: z.union([z.number(), z.string()]).nullish(),
    caption_text: z.string().nullish(),
    caption: z.union([z.object({ text: z.string().nullish() }).passthrough(), z.string()]).nullish(),
  })
  .passthrough();

const toProfile = (u: z.infer<typeof User> | z.infer<typeof UserShort>): ProviderProfile => ({
  platform: "instagram",
  externalId: u.pk,
  username: u.username,
  fullName: u.full_name || null,
  bio: "biography" in u && typeof u.biography === "string" && u.biography.trim() ? u.biography : null,
  externalUrl: "external_url" in u && typeof u.external_url === "string" && u.external_url ? u.external_url : null,
  isPrivate: Boolean(u.is_private),
});

export interface HikerApiOptions {
  accessKey: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * HikerAPI adapter (the only live Instagram provider). Endpoints from the published OpenAPI
 * spec (v1.8.4): /v1/user/by/username, /v1/user/by/id, /g2/user/followers, /g2/user/following,
 * /g2/user/medias. Page sizes, completeness and billing on 4xx are unverified; see
 * docs/discovery.md feasibility notes. Never sends credentials anywhere but HikerAPI.
 */
export class HikerApiProvider implements SocialProvider {
  readonly name = "hikerapi" as const;
  readonly isFixture = false;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: HikerApiOptions) {
    if (!opts.accessKey) throw new ProviderError("unauthorized", "HIKERAPI_ACCESS_KEY is not set");
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async resolveProfile(handle: string) {
    const username = handle.trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9._]{1,30}$/.test(username)) throw new ProviderError("not_found", "Invalid Instagram handle");
    return toProfile(User.parse(await this.get("/v1/user/by/username", { username })));
  }

  async getProfile(id: string) {
    return toProfile(User.parse(await this.get("/v1/user/by/id", { id })));
  }

  getFollowersPage(id: string, cursor: string | null) {
    return this.userPage("/g2/user/followers", id, cursor);
  }

  getFollowingPage(id: string, cursor: string | null) {
    return this.userPage("/g2/user/following", id, cursor);
  }

  async getRecentPostsPage(id: string, cursor: string | null): Promise<ProviderPage<ProviderPost>> {
    const params: Record<string, string> = { user_id: id };
    if (cursor) params.next_page_id = cursor;
    const page = this.parse(Page, await this.get("/g2/user/medias", params));
    const items = z.array(z.unknown()).catch([]).parse(page.response.items);
    const posts = items.flatMap((raw) => {
      const m = Media.safeParse(raw);
      if (!m.success) return [];
      const caption = m.data.caption_text ?? (typeof m.data.caption === "string" ? m.data.caption : m.data.caption?.text) ?? null;
      const t = m.data.taken_at;
      return [{ id: m.data.id, caption: caption?.trim() || null, takenAt: typeof t === "number" ? new Date(t * 1000).toISOString() : (t ?? null) }];
    });
    return { items: posts, nextCursor: page.next_page_id ?? null, complete: true };
  }

  private async userPage(path: string, id: string, cursor: string | null): Promise<ProviderPage<ProviderProfile>> {
    const params: Record<string, string> = { user_id: id };
    if (cursor) params.page_id = cursor;
    const page = this.parse(Page, await this.get(path, params));
    const users = z.array(z.unknown()).catch([]).parse(page.response.users);
    const items = users.flatMap((u) => {
      const r = UserShort.safeParse(u);
      return r.success ? [toProfile(r.data)] : [];
    });
    const limited = page.response.should_limit_list_of_followers === true;
    return { items, nextCursor: page.next_page_id ?? null, complete: !limited };
  }

  private parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
    const r = schema.safeParse(data);
    if (!r.success) throw new ProviderError("invalid_response", "Unexpected HikerAPI response shape", 200, true);
    return r.data;
  }

  private async get(path: string, params: Record<string, string>): Promise<unknown> {
    const url = new URL(path, this.opts.baseUrl ?? BASE_URL);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        headers: { "x-access-key": this.opts.accessKey, accept: "application/json" },
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 10_000),
      });
    } catch (e) {
      throw new ProviderError("unavailable", `HikerAPI request failed: ${(e as Error).name}`);
    }
    if (res.status === 401 || res.status === 402 || res.status === 403) {
      throw new ProviderError(res.status === 403 ? "private" : "unauthorized", `HikerAPI ${res.status}`, res.status, true);
    }
    if (res.status === 404) throw new ProviderError("not_found", "HikerAPI 404", 404, true);
    if (res.status === 429) throw new ProviderError("rate_limited", "HikerAPI 429", 429, false);
    if (!res.ok) throw new ProviderError("unavailable", `HikerAPI ${res.status}`, res.status, res.status < 500);
    try {
      return await res.json();
    } catch {
      throw new ProviderError("invalid_response", "HikerAPI returned non-JSON", res.status, true);
    }
  }
}
