/**
 * Loads the labeled demo network (shared/fixtures/demo-network.ts) into the HOSTED Supabase, for the
 * hosted demo with GOOSE_DEMO_NETWORK=1. Decided by Wajeeh, 2026-12-05.
 *
 *   pnpm db:seed:hosted-demo            # dry run: prints what it would write
 *   pnpm db:seed:hosted-demo --apply    # writes
 *
 * Reads .env.hosted (git-ignored): NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and
 * GOOSE_QUICK_LOGIN_KEY, the same values the hosted site uses.
 *
 * - Each demo person gets the profile id quick login gives their name, so
 *   /api/auth/quick-login?key=…&name=Sunny Wu signs in as the seeded Sunny.
 * - Someone who already has a real (non-fixture) profile with that name, e.g. the sender, keeps it:
 *   their row is never deleted or turned into a fixture; only an empty bio and interests are filled in.
 * - New rows are is_fixture = true and stay labeled "demo data" in the app.
 * - Safe to run again: upserts only. Nothing is deleted.
 */
import { createClient } from "@supabase/supabase-js";
import { DEMO_BLOCKS, DEMO_EXTERNAL_PROFILES, DEMO_FRIENDSHIPS, DEMO_IDENTITIES, DEMO_PROFILES, DEMO_SOCIAL_EDGES } from "../shared/fixtures/demo-network";
import { quickLoginKey, quickProfileId } from "../server/auth/quick-login";

const apply = process.argv.includes("--apply");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const quickKey = quickLoginKey();
if (!url || !serviceKey || !quickKey) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and GOOSE_QUICK_LOGIN_KEY (32+ chars) in .env.hosted.");
  process.exit(1);
}
const db = createClient(url, serviceKey, { auth: { persistSession: false } });

type Res<T> = { data: T | null; error: { message: string } | null };
const must = <T>(res: Res<T>, what: string): T => {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
};

async function main() {
  console.log(`${apply ? "Writing to" : "Dry run against"} ${new URL(url).host}`);

  // Real profiles that already exist, by name (case-insensitive): those people keep their own row.
  const existing = must<{ id: string; display_name: string; bio: string; interests: string[]; is_fixture: boolean }[]>(
    await db.from("profiles").select("id,display_name,bio,interests,is_fixture").in("display_name", DEMO_PROFILES.map((p) => p.displayName)),
    "read profiles",
  );
  const realByName = new Map<string, (typeof existing)[number][]>();
  for (const r of existing.filter((r) => !r.is_fixture)) realByName.set(r.display_name.toLowerCase(), [...(realByName.get(r.display_name.toLowerCase()) ?? []), r]);

  const idOf = new Map<string, string>();
  const fixtureRows = [];
  const fillIns: { id: string; patch: Record<string, unknown>; name: string }[] = [];
  for (const p of DEMO_PROFILES) {
    const real = realByName.get(p.displayName.toLowerCase()) ?? [];
    if (real.length > 1) throw new Error(`more than one real profile is named "${p.displayName}"; rename one first`);
    if (real.length === 1) {
      const r = real[0];
      idOf.set(p.id, r.id);
      if (!r.bio && !r.interests.length) fillIns.push({ id: r.id, name: p.displayName, patch: { bio: p.bio, interests: p.interests, instagram_handle: p.instagramHandle } });
      continue;
    }
    const id = quickProfileId(quickKey!, p.displayName);
    idOf.set(p.id, id);
    fixtureRows.push({
      id, display_name: p.displayName, bio: p.bio, interests: p.interests, goals: p.goals, instagram_handle: p.instagramHandle,
      discoverable: p.discoverable, delivery_opt_in: p.deliveryOptIn, is_fixture: true,
    });
  }

  const pair = (a: string, b: string) => (a < b ? [a, b] : [b, a]);
  const friendships = DEMO_FRIENDSHIPS.map((f) => {
    const [a, b] = pair(idOf.get(f.userA)!, idOf.get(f.userB)!);
    return { user_a: a, user_b: b, status: "accepted", requested_by: a, accepted_at: new Date().toISOString() };
  });
  const blocks = DEMO_BLOCKS.map((b) => ({ blocker_id: idOf.get(b.blockerId)!, blocked_id: idOf.get(b.blockedId)! }));
  const externals = DEMO_EXTERNAL_PROFILES.map((x) => ({ platform: x.platform, external_id: x.externalId, username: x.username, public_bio: x.publicBio, interest_tags: x.interestTags }));
  const edges = DEMO_SOCIAL_EDGES.map((e) => ({ platform: "instagram", source_external_id: e.sourceExternalId, target_external_id: e.targetExternalId, relationship_type: e.relationshipType, provenance: "fixture" }));

  console.log(`Real people kept (${idOf.size - fixtureRows.length}): ${DEMO_PROFILES.filter((p) => realByName.has(p.displayName.toLowerCase())).map((p) => p.displayName).join(", ") || "none"}`);
  console.log(`Empty real profiles filled in: ${fillIns.map((f) => f.name).join(", ") || "none"}`);
  console.log(`Demo profiles: ${fixtureRows.length}, friendships: ${friendships.length}, blocks: ${blocks.length}, Instagram accounts: ${externals.length}, linked accounts: ${Object.keys(DEMO_IDENTITIES).length}, mutual edges: ${edges.length}`);
  if (!apply) return console.log("Dry run only. Add --apply to write.");

  must(await db.from("profiles").upsert(fixtureRows, { onConflict: "id" }), "profiles");
  for (const f of fillIns) must(await db.from("profiles").update(f.patch).eq("id", f.id), `fill in ${f.name}`);
  must(await db.from("friendships").upsert(friendships, { onConflict: "user_a,user_b", ignoreDuplicates: true }), "friendships");
  if (blocks.length) must(await db.from("blocks").upsert(blocks, { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true }), "blocks");
  const xs = must<{ id: string; external_id: string }[]>(
    await db.from("external_profiles").upsert(externals, { onConflict: "platform,external_id" }).select("id,external_id"),
    "external_profiles",
  );
  const xId = new Map(xs.map((x) => [x.external_id, x.id]));
  const identities = Object.entries(DEMO_IDENTITIES).map(([profile, ext]) => ({ profile_id: idOf.get(profile)!, external_profile_id: xId.get(ext)!, verification_status: "claimed" }));
  must(await db.from("goose_identities").upsert(identities, { onConflict: "profile_id,external_profile_id", ignoreDuplicates: true }), "goose_identities");
  must(await db.from("social_edges").upsert(edges, { onConflict: "platform,source_external_id,target_external_id,relationship_type" }), "social_edges");
  console.log("Done.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
