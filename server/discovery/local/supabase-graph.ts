import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExternalProfile, Profile } from "@/shared/contracts";
import type { DiscoveryGraph } from "./graph";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXTERNAL_ID = /^[A-Za-z0-9._-]{1,64}$/;
/** Ids are interpolated into PostgREST `or()` filters, so anything else is rejected up front. */
export const isUuid = (s: string) => UUID.test(s);
export const isExternalId = (s: string) => EXTERNAL_ID.test(s);

type Res<T> = { data: T | null; error: { message: string } | null };
export function must<T>(res: Res<T>, what: string): T {
  if (res.error) throw new Error(`${what} failed: ${res.error.message}`);
  return (res.data ?? []) as T;
}

interface ProfileRow {
  id: string;
  auth_user_id: string | null;
  display_name: string;
  bio: string;
  interests: string[];
  goals: string;
  instagram_handle: string | null;
  discoverable: boolean;
  delivery_opt_in: boolean;
  is_fixture: boolean;
  created_at: string;
}
interface ExternalRow {
  id: string;
  platform: "instagram" | "manual_import";
  external_id: string;
  username: string;
  public_bio: string | null;
  interest_tags: string[];
  fetched_at: string;
}
type Embedded<T> = T | T[] | null;
const one = <T>(e: Embedded<T>): T | null => (Array.isArray(e) ? (e[0] ?? null) : e);

const PROFILE_COLS = "id,auth_user_id,display_name,bio,interests,goals,instagram_handle,discoverable,delivery_opt_in,is_fixture,created_at";
const EXTERNAL_COLS = "id,platform,external_id,username,public_bio,interest_tags,fetched_at";

export const toProfile = (r: ProfileRow): Profile => ({
  id: r.id,
  authUserId: r.auth_user_id,
  displayName: r.display_name,
  bio: r.bio,
  interests: r.interests,
  goals: r.goals,
  instagramHandle: r.instagram_handle,
  discoverable: r.discoverable,
  deliveryOptIn: r.delivery_opt_in,
  isFixture: r.is_fixture,
  createdAt: new Date(r.created_at).toISOString(),
});

const toExternal = (r: ExternalRow): ExternalProfile => ({
  id: r.id,
  platform: r.platform,
  externalId: r.external_id,
  username: r.username,
  publicBio: r.public_bio,
  interestTags: r.interest_tags,
  fetchedAt: new Date(r.fetched_at).toISOString(),
});

export interface SupabaseGraphOptions {
  /** Tests and local demos only: read `is_fixture` profiles and `fixture` edges too. */
  includeFixtures?: boolean;
}

/**
 * DiscoveryGraph over the Goose tables (spec §7), read server-side with the service role and
 * always scoped to one sender's two-edge neighbourhood, never a whole-graph scan. Real runs
 * never see fixture profiles or fixture edges.
 */
export function supabaseDiscoveryGraph(db: SupabaseClient, opts: SupabaseGraphOptions = {}): DiscoveryGraph {
  const fixtures = opts.includeFixtures ?? false;
  return {
    isFixture: fixtures,
    async acceptedFriendIds(id) {
      if (!isUuid(id)) return [];
      const rows = must<{ user_a: string; user_b: string }[]>(
        await db.from("friendships").select("user_a,user_b").eq("status", "accepted").or(`user_a.eq.${id},user_b.eq.${id}`),
        "friendships",
      );
      return rows.map((r) => (r.user_a === id ? r.user_b : r.user_a));
    },
    async blockedEitherWay(id) {
      if (!isUuid(id)) return [];
      const rows = must<{ blocker_id: string; blocked_id: string }[]>(
        await db.from("blocks").select("blocker_id,blocked_id").or(`blocker_id.eq.${id},blocked_id.eq.${id}`),
        "blocks",
      );
      return rows.map((r) => (r.blocker_id === id ? r.blocked_id : r.blocker_id));
    },
    async profiles(ids) {
      const ok = [...new Set(ids.filter(isUuid))];
      if (!ok.length) return [];
      let q = db.from("profiles").select(PROFILE_COLS).in("id", ok);
      if (!fixtures) q = q.eq("is_fixture", false);
      return must<ProfileRow[]>(await q, "profiles").map(toProfile);
    },
    async identityOf(id) {
      if (!isUuid(id)) return null;
      const rows = must<{ external_profiles: Embedded<{ external_id: string }> }[]>(
        await db.from("goose_identities").select("external_profiles!inner(external_id,platform)").eq("profile_id", id).eq("external_profiles.platform", "instagram").limit(1),
        "goose_identities",
      );
      return rows[0] ? (one(rows[0].external_profiles)?.external_id ?? null) : null;
    },
    async profileForExternal(externalId) {
      if (!isExternalId(externalId)) return null;
      const rows = must<{ profile_id: string }[]>(
        await db
          .from("goose_identities")
          .select("profile_id,external_profiles!inner(external_id,platform)")
          .eq("external_profiles.platform", "instagram")
          .eq("external_profiles.external_id", externalId)
          .limit(1),
        "goose_identities",
      );
      return rows[0]?.profile_id ?? null;
    },
    async externalProfiles(externalIds) {
      const ok = [...new Set(externalIds.filter(isExternalId))];
      if (!ok.length) return [];
      return must<ExternalRow[]>(await db.from("external_profiles").select(EXTERNAL_COLS).eq("platform", "instagram").in("external_id", ok), "external_profiles").map(toExternal);
    },
    async cachedMutuals(externalId, freshAfter) {
      if (!isExternalId(externalId)) return null;
      let q = db
        .from("social_edges")
        .select("source_external_id,target_external_id")
        .eq("platform", "instagram")
        .eq("relationship_type", "mutual")
        .gte("observed_at", freshAfter.toISOString())
        .or(`source_external_id.eq.${externalId},target_external_id.eq.${externalId}`);
      if (!fixtures) q = q.neq("provenance", "fixture");
      const rows = must<{ source_external_id: string; target_external_id: string }[]>(await q, "social_edges");
      const ids = rows.map((r) => (r.source_external_id === externalId ? r.target_external_id : r.source_external_id));
      return ids.length ? [...new Set(ids)] : null;
    },
  };
}
