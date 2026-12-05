import type { ExternalProfile, ProviderPage, ProviderService } from "@/shared/contracts";
import { ProviderError, type ProviderProfile, type SocialProvider } from "./types";

const toExternal = (p: ProviderProfile): ExternalProfile => {
  // The shared contract (frozen) only knows Instagram; other CaptAPI platforms need it widened first.
  if (p.platform !== "instagram") throw new ProviderError("unavailable", `The shared provider contract does not cover ${p.platform} yet`);
  return toExternalInstagram(p, p.platform);
};

const toExternalInstagram = (p: ProviderProfile, platform: "instagram"): ExternalProfile => ({
  id: `${platform}:${p.externalId}`,
  platform,
  externalId: p.externalId,
  username: p.username,
  publicBio: p.bio,
  interestTags: [],
  fetchedAt: new Date().toISOString(),
});

const empty = <T>(limitation: string): ProviderPage<T> => ({ items: [], nextCursor: null, complete: false, limitations: [limitation], usage: { requests: 1, billable: 1 } });

/**
 * Exposes a raw provider (HikerAPI or fixture) through the shared `ProviderService` contract.
 * Private/missing accounts become honest limitations; outages still throw.
 */
export function toContractProvider(p: SocialProvider): ProviderService {
  const soft = async <T>(fn: () => Promise<T>, onPrivate: () => T): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ProviderError && (e.kind === "private" || e.kind === "not_found")) return onPrivate();
      throw e;
    }
  };
  const users = async (fn: () => Promise<{ items: ProviderProfile[]; nextCursor: string | null; complete: boolean }>) =>
    soft(async (): Promise<ProviderPage<{ externalId: string; username: string }>> => {
      const r = await fn();
      return {
        items: r.items.map((u) => ({ externalId: u.externalId, username: u.username })),
        nextCursor: r.nextCursor,
        complete: r.complete,
        limitations: r.complete ? [] : ["Provider limited the list."],
        usage: { requests: 1, billable: 1 },
      };
    }, () => empty("Account is private."));
  return {
    resolveProfile: (h) => soft(async () => toExternal(await p.resolveProfile(h)), () => null),
    getProfile: (id) => soft(async () => toExternal(await p.getProfile(id)), () => null),
    getFollowersPage: (id, c) => users(() => p.getFollowersPage(id, c)),
    getFollowingPage: (id, c) => users(() => p.getFollowingPage(id, c)),
    getRecentPostsPage: (id, c) =>
      soft(async () => {
        const r = await p.getRecentPostsPage(id, c);
        return {
          items: r.items.flatMap((x) => (x.caption ? [{ caption: x.caption, takenAt: x.takenAt ?? "" }] : [])),
          nextCursor: r.nextCursor,
          complete: r.complete,
          limitations: [],
          usage: { requests: 1, billable: 1 },
        };
      }, () => empty("Account is private.")),
  };
}
