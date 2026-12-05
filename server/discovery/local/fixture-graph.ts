import type { ExternalProfile, SocialEdge } from "@/shared/contracts";
import {
  FIXTURE_BLOCKS,
  FIXTURE_EXTERNAL_PROFILES,
  FIXTURE_FRIENDSHIPS,
  FIXTURE_IDENTITIES,
  FIXTURE_PROFILES,
  FIXTURE_SOCIAL_EDGES,
} from "@/shared/fixtures/graph";
import type { DiscoveryGraph } from "./graph";

export interface FixtureGraphOptions {
  /** Extra profile → Instagram identities (labeled demo data only). */
  identities?: Record<string, string>;
  edges?: SocialEdge[];
  externalProfiles?: ExternalProfile[];
}

/** DiscoveryGraph over shared/fixtures. Dev routes and tests only. */
export function fixtureDiscoveryGraph(opts: FixtureGraphOptions = {}): DiscoveryGraph {
  const identities = { ...FIXTURE_IDENTITIES, ...opts.identities };
  const edges = opts.edges ?? FIXTURE_SOCIAL_EDGES;
  const externals = opts.externalProfiles ?? FIXTURE_EXTERNAL_PROFILES;
  return {
    isFixture: true,
    async acceptedFriendIds(id) {
      return FIXTURE_FRIENDSHIPS.filter((f) => f.status === "accepted" && (f.userA === id || f.userB === id)).map((f) => (f.userA === id ? f.userB : f.userA));
    },
    async blockedEitherWay(id) {
      return FIXTURE_BLOCKS.filter((b) => b.blockerId === id || b.blockedId === id).map((b) => (b.blockerId === id ? b.blockedId : b.blockerId));
    },
    async profiles(ids) {
      return FIXTURE_PROFILES.filter((p) => ids.includes(p.id));
    },
    async identityOf(id) {
      return identities[id] ?? null;
    },
    async profileForExternal(externalId) {
      return Object.entries(identities).find(([, x]) => x === externalId)?.[0] ?? null;
    },
    async externalProfiles(ids) {
      return externals.filter((p) => ids.includes(p.externalId));
    },
    async cachedMutuals(externalId, freshAfter) {
      const fresh = edges.filter((e) => e.relationshipType === "mutual" && new Date(e.observedAt) >= freshAfter);
      const ids = fresh.flatMap((e) => (e.sourceExternalId === externalId ? [e.targetExternalId] : e.targetExternalId === externalId ? [e.sourceExternalId] : []));
      return ids.length ? [...new Set(ids)] : null;
    },
  };
}
