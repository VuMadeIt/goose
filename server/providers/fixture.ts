import { FIXTURE_EXTERNAL_PROFILES, FIXTURE_SOCIAL_EDGES } from "@/shared/fixtures/graph";
import { ProviderError, type ProviderPage, type ProviderPost, type ProviderProfile, type SocialProvider } from "./types";

export interface FixtureProviderOptions {
  pageSize?: number;
  /** Accounts that behave like private lists. */
  privateIds?: string[];
  /** Fail every call for these accounts (simulated outage). */
  failingIds?: string[];
  /** Fail everything (provider down). */
  down?: boolean;
  /** Accounts whose follower list is truncated. */
  partialIds?: string[];
  latencyMs?: number;
  posts?: Record<string, string[]>;
  network?: FixtureNetwork;
}

/** A labeled synthetic Instagram network. Mutual pairs are symmetric. */
export interface FixtureNetwork {
  profiles: Array<{ externalId: string; username: string; publicBio: string | null }>;
  mutuals: Array<[string, string]>;
  posts?: Record<string, string[]>;
}

/** The shared fixture graph's external side (shared/fixtures/graph.ts). */
export const SHARED_FIXTURE_NETWORK: FixtureNetwork = {
  profiles: FIXTURE_EXTERNAL_PROFILES,
  mutuals: FIXTURE_SOCIAL_EDGES.filter((e) => e.relationshipType === "mutual").map((e) => [e.sourceExternalId, e.targetExternalId]),
};


/**
 * Labeled fixture provider. Same interface as HikerAPI so the swarm can't tell, but every
 * result is fixture data and is labeled as such upstream.
 */
export class FixtureProvider implements SocialProvider {
  readonly name = "fixture" as const;
  readonly isFixture = true;
  readonly calls: string[] = [];
  private readonly profiles = new Map<string, ProviderProfile>();
  private readonly mutuals = new Map<string, string[]>();
  private readonly network: FixtureNetwork;

  constructor(private readonly opts: FixtureProviderOptions = {}) {
    this.network = opts.network ?? SHARED_FIXTURE_NETWORK;
    for (const [a, b] of this.network.mutuals) {
      this.mutuals.set(a, [...(this.mutuals.get(a) ?? []), b]);
      this.mutuals.set(b, [...(this.mutuals.get(b) ?? []), a]);
    }
    for (const e of this.network.profiles) {
      this.profiles.set(e.externalId, {
        platform: "instagram",
        externalId: e.externalId,
        username: e.username,
        fullName: null,
        bio: e.publicBio,
        externalUrl: null,
        isPrivate: (opts.privateIds ?? []).includes(e.externalId),
      });
    }
  }

  async resolveProfile(handle: string) {
    await this.tick(`resolve:${handle}`);
    const username = handle.replace(/^@/, "").toLowerCase();
    const p = [...this.profiles.values()].find((x) => x.username === username);
    if (!p) throw new ProviderError("not_found", "No fixture profile", 404, true);
    return p;
  }

  async getProfile(id: string) {
    await this.tick(`profile:${id}`, id);
    const p = this.profiles.get(id);
    if (!p) throw new ProviderError("not_found", "No fixture profile", 404, true);
    return p;
  }

  getFollowersPage(id: string, cursor: string | null) {
    return this.listPage("followers", id, cursor);
  }

  getFollowingPage(id: string, cursor: string | null) {
    return this.listPage("following", id, cursor);
  }

  async getRecentPostsPage(id: string, cursor: string | null): Promise<ProviderPage<ProviderPost>> {
    await this.tick(`posts:${id}:${cursor ?? ""}`, id);
    if (this.profiles.get(id)?.isPrivate) throw new ProviderError("private", "Private account", 403, true);
    const captions = (this.opts.posts ?? this.network.posts ?? {})[id] ?? [];
    return {
      items: captions.map((caption, i) => ({ id: `${id}_post_${i}`, caption, takenAt: "2026-12-01T00:00:00.000Z" })),
      nextCursor: null,
      complete: true,
    };
  }

  private async listPage(kind: string, id: string, cursor: string | null): Promise<ProviderPage<ProviderProfile>> {
    await this.tick(`${kind}:${id}:${cursor ?? ""}`, id);
    const p = this.profiles.get(id);
    if (!p) throw new ProviderError("not_found", "No fixture profile", 404, true);
    if (p.isPrivate) throw new ProviderError("private", "Private account", 403, true);
    // Fixture lists are already mutual: followers == following.
    let ids = this.mutuals.get(id) ?? [];
    const partial = (this.opts.partialIds ?? []).includes(id);
    if (partial) ids = ids.slice(0, Math.ceil(ids.length / 2));
    const size = this.opts.pageSize ?? 2;
    const start = cursor ? Number(cursor) : 0;
    const slice = ids.slice(start, start + size);
    const next = start + size < ids.length ? String(start + size) : null;
    return {
      items: slice.flatMap((x) => this.profiles.get(x) ?? []).map((x) => ({ ...x, bio: null })),
      nextCursor: next,
      complete: !partial,
    };
  }

  private async tick(call: string, id?: string) {
    this.calls.push(call);
    if (this.opts.latencyMs) await new Promise((r) => setTimeout(r, this.opts.latencyMs));
    if (this.opts.down) throw new ProviderError("unavailable", "Fixture provider is down", 503, false);
    if (id && (this.opts.failingIds ?? []).includes(id)) throw new ProviderError("unavailable", "Fixture outage", 500, false);
  }
}
