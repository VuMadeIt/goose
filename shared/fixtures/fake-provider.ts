/** Fixture ProviderService (stands in for HikerAPI). Never makes network calls. */
import type { ExternalProfile, ProviderPage, ProviderService } from "../contracts";
import { FIXTURE_EXTERNAL_PROFILES, FIXTURE_SOCIAL_EDGES } from "./graph";

export type FakeProviderMode = "ok" | "fail" | "private" | "partial";

export class FakeProviderService implements ProviderService {
  requests = 0;
  constructor(private mode: FakeProviderMode = "ok") {}

  private page<T>(items: T[]): ProviderPage<T> {
    this.requests++;
    if (this.mode === "fail") throw new Error("fixture provider failure");
    if (this.mode === "private") return { items: [], nextCursor: null, complete: false, limitations: ["Account is private."], usage: { requests: 1, billable: 1 } };
    if (this.mode === "partial") return { items: items.slice(0, 1), nextCursor: null, complete: false, limitations: ["Provider limited the list."], usage: { requests: 1, billable: 1 } };
    return { items, nextCursor: null, complete: true, limitations: [], usage: { requests: 1, billable: 1 } };
  }

  async resolveProfile(handle: string): Promise<ExternalProfile | null> {
    this.requests++;
    return FIXTURE_EXTERNAL_PROFILES.find((p) => p.username === handle) ?? null;
  }
  async getProfile(externalId: string): Promise<ExternalProfile | null> {
    this.requests++;
    return FIXTURE_EXTERNAL_PROFILES.find((p) => p.externalId === externalId) ?? null;
  }
  private neighbours(externalId: string) {
    return FIXTURE_SOCIAL_EDGES.filter((e) => e.sourceExternalId === externalId)
      .map((e) => FIXTURE_EXTERNAL_PROFILES.find((p) => p.externalId === e.targetExternalId))
      .filter((p): p is ExternalProfile => !!p)
      .map((p) => ({ externalId: p.externalId, username: p.username }));
  }
  async getFollowersPage(externalId: string) {
    return this.page(this.neighbours(externalId));
  }
  async getFollowingPage(externalId: string) {
    return this.page(this.neighbours(externalId));
  }
  async getRecentPostsPage(externalId: string) {
    const p = FIXTURE_EXTERNAL_PROFILES.find((x) => x.externalId === externalId);
    return this.page(p?.publicBio ? [{ caption: p.publicBio, takenAt: p.fetchedAt }] : []);
  }
}
