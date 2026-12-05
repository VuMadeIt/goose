import type { Id } from "@/shared/contracts";
import type { BlockRepo, FriendshipRepo, ProfileRepo } from "@/server/profiles/repo";
import type { DiscoveryGraph } from "./graph";

export interface J1Repos {
  profiles: Pick<ProfileRepo, "getMany">;
  friendships: Pick<FriendshipRepo, "listFor">;
  blocks: Pick<BlockRepo, "isBlockedEitherWay">;
}

/**
 * DiscoveryGraph over J1's profile, friendship and block repositories, so friendships accepted
 * in the app show up in discovery straight away. J1 has no Instagram identities yet, so those
 * reads go to `externals` (the labeled fixture graph in dev).
 */
export function j1DiscoveryGraph(repos: () => Promise<J1Repos>, externals: DiscoveryGraph): DiscoveryGraph {
  const accepted = async (id: Id) => {
    const r = await repos();
    return (await r.friendships.listFor(id)).filter((f) => f.status === "accepted").map((f) => (f.userA === id ? f.userB : f.userA));
  };
  return {
    isFixture: externals.isFixture,
    acceptedFriendIds: accepted,
    // J1 only answers pairwise, so check everyone discovery could reach: friends and their friends.
    async blockedEitherWay(id) {
      const r = await repos();
      const friends = await accepted(id);
      const reach = new Set(friends);
      for (const f of friends) for (const g of await accepted(f)) if (g !== id) reach.add(g);
      const blocked: Id[] = [];
      for (const other of reach) if (await r.blocks.isBlockedEitherWay(id, other)) blocked.push(other);
      return blocked;
    },
    profiles: async (ids) => (await repos()).profiles.getMany(ids),
    identityOf: (id) => externals.identityOf(id),
    profileForExternal: (x) => externals.profileForExternal(x),
    externalProfiles: (xs) => externals.externalProfiles(xs),
    cachedMutuals: (x, fresh) => externals.cachedMutuals(x, fresh),
  };
}
