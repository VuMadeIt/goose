import type { ExternalProfile, Id, Profile } from "@/shared/contracts";

/**
 * Read-only graph port for discovery. J1's profile/friendship repos and W2's tables implement
 * it later; until then the fixture adapter does. Instagram is the only external platform.
 */
export interface DiscoveryGraph {
  readonly isFixture: boolean;
  acceptedFriendIds(profileId: Id): Promise<Id[]>;
  blockedEitherWay(profileId: Id): Promise<Id[]>;
  profiles(ids: Id[]): Promise<Profile[]>;
  /** The profile's linked Instagram external id, if any. */
  identityOf(profileId: Id): Promise<string | null>;
  profileForExternal(externalId: string): Promise<Id | null>;
  externalProfiles(externalIds: string[]): Promise<ExternalProfile[]>;
  /** Fresh cached mutual follows (followers ∩ following), or null when none are cached. */
  cachedMutuals(externalId: string, freshAfter: Date): Promise<string[] | null>;
}
