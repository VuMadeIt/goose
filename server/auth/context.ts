/**
 * Composition root for J1 services. One instance per server process.
 *
 * Dev and tests: in-memory repositories; in dev they are seeded with the
 * labeled synthetic fixture graph (`is_fixture`) so /dev/messaging works.
 * Production: refuses to start on in-memory storage. The Supabase repository
 * adapters are the next J1 milestone (tables already exist in the init migration).
 */
import type { Profile, Friendship } from "@/shared/contracts";
import { ScopedEventBus } from "./event-bus";
import { DevGuestVerifier, GuestService, InMemoryGuestSessionRepo, SupabaseEmailOtpVerifier } from "./guest";
import { isProduction, sessionSecret } from "./session";
import { supabaseConfigured } from "./supabase";
import { FriendshipService } from "@/server/profiles/friendship-service";
import { ProfileService } from "@/server/profiles/profile-service";
import {
  InMemoryBlockRepo, InMemoryConnectionInviteRepo, InMemoryFriendshipRepo, InMemoryProfileRepo, InMemoryReportRepo,
} from "@/server/profiles/repo";

export type AuthContextOptions = {
  now?: () => Date;
  seed?: { profiles: Profile[]; friendships: Friendship[]; blocks: Array<{ blockerId: string; blockedId: string }> };
  /** Force the dev verifier (tests). */
  devVerifier?: boolean;
};

export function createAuthContext(opts: AuthContextOptions = {}) {
  const now = opts.now ?? (() => new Date());
  const bus = new ScopedEventBus(now);
  const profiles = new InMemoryProfileRepo(opts.seed?.profiles);
  const friendships = new InMemoryFriendshipRepo(opts.seed?.friendships);
  const blocks = new InMemoryBlockRepo(opts.seed?.blocks);
  const invites = new InMemoryConnectionInviteRepo();
  const reports = new InMemoryReportRepo();
  const guests = new InMemoryGuestSessionRepo();
  const verifier =
    !opts.devVerifier && supabaseConfigured()
      ? new SupabaseEmailOtpVerifier(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
      : new DevGuestVerifier(now);
  return {
    now,
    bus,
    repos: { profiles, friendships, blocks, invites, reports, guests },
    guestService: new GuestService({ repo: guests, verifier, contactSecret: sessionSecret(), now }),
    profileService: new ProfileService({ profiles, now }),
    friendshipService: new FriendshipService({ friendships, profiles, blocks, invites, publish: bus.publish, now }),
  };
}
export type AuthContext = ReturnType<typeof createAuthContext>;

const g = globalThis as typeof globalThis & { __gooseAuth?: Promise<AuthContext> };

export function getAuthContext(): Promise<AuthContext> {
  g.__gooseAuth ??= (async () => {
    if (isProduction()) {
      throw new Error("Goose auth: Supabase repositories are not wired yet; in-memory storage is dev/test only.");
    }
    // Labeled synthetic fixtures, dev only. Loaded lazily so production bundles never depend on them.
    const fx = await import("@/shared/fixtures/graph");
    return createAuthContext({ seed: { profiles: fx.FIXTURE_PROFILES, friendships: fx.FIXTURE_FRIENDSHIPS, blocks: fx.FIXTURE_BLOCKS } });
  })();
  return g.__gooseAuth;
}
