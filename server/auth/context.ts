/**
 * Composition root for J1 services. One instance per server process.
 *
 * Storage (see `storageMode`):
 *   - postgres: when NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set. Repositories
 *     call the server-only RPCs drafted in supabase/migrations/20261205030000_auth_profile_repo_rpc.sql.
 *   - memory: dev and tests only, seeded in dev with the labeled synthetic fixture graph
 *     (`is_fixture`) so /dev/messaging works. GOOSE_STORAGE=memory forces it in dev.
 * Production refuses to start on in-memory storage.
 */
import type { Profile, Friendship } from "@/shared/contracts";
import { ScopedEventBus } from "./event-bus";
import { DevGuestVerifier, GuestService, InMemoryGuestSessionRepo, SupabaseEmailOtpVerifier, type GuestSessionRepo } from "./guest";
import { createServiceRpc, serviceRoleConfigured, type Rpc } from "./pg";
import { PgGuestSessionRepo } from "./pg-guest-repo";
import { SupabaseRealtimeRelay, type EventRelay } from "./realtime";
import { sessionSecret } from "./session";
import { supabaseConfigured } from "./supabase";
import { FriendshipService } from "@/server/profiles/friendship-service";
import { ProfileService } from "@/server/profiles/profile-service";
import { PgBlockRepo, PgConnectionInviteRepo, PgFriendshipRepo, PgProfileRepo, PgReportRepo } from "@/server/profiles/pg-repo";
import {
  InMemoryBlockRepo, InMemoryConnectionInviteRepo, InMemoryFriendshipRepo, InMemoryProfileRepo, InMemoryReportRepo,
  type BlockRepo, type ConnectionInviteRepo, type FriendshipRepo, type ProfileRepo, type ReportRepo,
} from "@/server/profiles/repo";

export type StorageMode = "postgres" | "memory";

/** Which storage this process uses. Throws in production when Postgres isn't configured. */
export function storageMode(env: Record<string, string | undefined> = process.env): StorageMode {
  const production = env.NODE_ENV === "production";
  if (env.GOOSE_STORAGE === "memory") {
    if (production) throw new Error("Goose: GOOSE_STORAGE=memory is dev/test only.");
    return "memory";
  }
  if (serviceRoleConfigured(env)) return "postgres";
  if (production) throw new Error("Goose: set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY; in-memory storage is dev/test only.");
  return "memory";
}

export type AuthContextOptions = {
  now?: () => Date;
  seed?: { profiles: Profile[]; friendships: Friendship[]; blocks: Array<{ blockerId: string; blockedId: string }> };
  /** Force the dev verifier (tests). */
  devVerifier?: boolean;
  /** Use the Postgres repositories over this RPC caller (service role, or a PGlite shim in tests). */
  rpc?: Rpc;
  /** Relay events to other server instances (Supabase Realtime in production). */
  relay?: EventRelay;
};

type Repos = {
  profiles: ProfileRepo; friendships: FriendshipRepo; blocks: BlockRepo; invites: ConnectionInviteRepo; reports: ReportRepo; guests: GuestSessionRepo;
};

/**
 * Supabase Realtime relay for live events across server instances. On with Postgres storage;
 * GOOSE_REALTIME=off disables it (single instance, or Realtime not enabled on the project).
 */
export function createRealtimeRelay(env: Record<string, string | undefined> = process.env): SupabaseRealtimeRelay | null {
  if (env.GOOSE_REALTIME === "off" || !serviceRoleConfigured(env)) return null;
  return new SupabaseRealtimeRelay({ url: env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey: env.SUPABASE_SERVICE_ROLE_KEY!, topicSecret: sessionSecret() });
}

export function createAuthContext(opts: AuthContextOptions = {}) {
  const now = opts.now ?? (() => new Date());
  const bus = new ScopedEventBus(now, opts.relay ?? null);
  const rpc = opts.rpc ?? null;
  if (rpc && opts.seed) throw new Error("fixture seeds are for in-memory storage; use pnpm db:seed:fixtures for Postgres");
  const repos: Repos = rpc
    ? {
        profiles: new PgProfileRepo(rpc), friendships: new PgFriendshipRepo(rpc, now), blocks: new PgBlockRepo(rpc),
        invites: new PgConnectionInviteRepo(rpc), reports: new PgReportRepo(rpc), guests: new PgGuestSessionRepo(rpc),
      }
    : {
        profiles: new InMemoryProfileRepo(opts.seed?.profiles), friendships: new InMemoryFriendshipRepo(opts.seed?.friendships),
        blocks: new InMemoryBlockRepo(opts.seed?.blocks), invites: new InMemoryConnectionInviteRepo(), reports: new InMemoryReportRepo(),
        guests: new InMemoryGuestSessionRepo(),
      };
  const { profiles, friendships, blocks, invites, guests } = repos;
  const verifier =
    !opts.devVerifier && supabaseConfigured()
      ? new SupabaseEmailOtpVerifier(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
      : new DevGuestVerifier(now);
  return {
    now,
    bus,
    rpc,
    storage: (rpc ? "postgres" : "memory") as StorageMode,
    repos,
    guestService: new GuestService({ repo: guests, verifier, contactSecret: sessionSecret(), now }),
    profileService: new ProfileService({ profiles, now }),
    friendshipService: new FriendshipService({ friendships, profiles, blocks, invites, publish: bus.publish, now }),
  };
}
export type AuthContext = ReturnType<typeof createAuthContext>;

const g = globalThis as typeof globalThis & { __gooseAuth?: Promise<AuthContext> };

export function getAuthContext(): Promise<AuthContext> {
  g.__gooseAuth ??= (async () => {
    if (storageMode() === "postgres") return createAuthContext({ rpc: createServiceRpc()!, relay: createRealtimeRelay() ?? undefined });
    // Labeled synthetic demo network, dev only. Loaded lazily so production bundles never depend on it.
    const fx = await import("@/shared/fixtures/demo-network");
    return createAuthContext({ seed: { profiles: fx.DEMO_PROFILES, friendships: fx.DEMO_FRIENDSHIPS, blocks: fx.DEMO_BLOCKS } });
  })();
  return g.__gooseAuth;
}
