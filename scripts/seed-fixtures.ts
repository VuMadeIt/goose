/**
 * Seeds the synthetic demo network (shared/fixtures/demo-network.ts) into LOCAL Supabase only.
 * Refuses any non-local URL and only ever touches rows where is_fixture = true.
 *   pnpm db:start && pnpm db:seed:fixtures
 */
import { createClient } from "@supabase/supabase-js";
import { DEMO_BLOCKS as FIXTURE_BLOCKS, DEMO_FRIENDSHIPS as FIXTURE_FRIENDSHIPS, DEMO_PROFILES as FIXTURE_PROFILES } from "../shared/fixtures/demo-network";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const host = (() => { try { return new URL(url).hostname; } catch { return ""; } })();
if (!["localhost", "127.0.0.1"].includes(host)) {
  console.error(`Refusing to seed: NEXT_PUBLIC_SUPABASE_URL must be local (got "${url || "unset"}").`);
  process.exit(1);
}
if (!key) {
  console.error("SUPABASE_SERVICE_ROLE_KEY is not set (see `pnpm exec supabase status`).");
  process.exit(1);
}

const db = createClient(url, key, { auth: { persistSession: false } });

async function main() {
  // Remove previous fixture rows only. Real participant rows are never touched.
  const { error: delErr } = await db.from("profiles").delete().eq("is_fixture", true);
  if (delErr) throw delErr;

  const { data: rows, error } = await db
    .from("profiles")
    .insert(FIXTURE_PROFILES.map((p) => ({
      display_name: p.displayName, bio: p.bio, interests: p.interests, goals: p.goals,
      discoverable: p.discoverable, delivery_opt_in: p.deliveryOptIn, is_fixture: true,
    })))
    .select("id, display_name");
  if (error) throw error;

  const idOf = new Map(FIXTURE_PROFILES.map((p) => [p.id, rows!.find((r) => r.display_name === p.displayName)!.id as string]));
  const friendships = FIXTURE_FRIENDSHIPS.map((f) => {
    const [a, b] = [idOf.get(f.userA)!, idOf.get(f.userB)!].sort();
    return { user_a: a, user_b: b, status: "accepted", requested_by: a, accepted_at: new Date().toISOString() };
  });
  const { error: fErr } = await db.from("friendships").insert(friendships);
  if (fErr) throw fErr;
  const { error: bErr } = await db.from("blocks").insert(FIXTURE_BLOCKS.map((b) => ({ blocker_id: idOf.get(b.blockerId), blocked_id: idOf.get(b.blockedId) })));
  if (bErr) throw bErr;
  console.log(`Seeded ${rows!.length} fixture profiles, ${friendships.length} friendships, ${FIXTURE_BLOCKS.length} block(s).`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
