/**
 * CaptAPI trial, step 1: what each platform really returns, and what it costs.
 *
 *   pnpm exec tsx --env-file=.env scripts/captapi-probe.ts            # all platforms
 *   pnpm exec tsx --env-file=.env scripts/captapi-probe.ts tiktok x   # some
 *
 * Reads only public organization or public-figure accounts (below), one profile call plus one
 * small page of posts or follows per platform. Uses CaptAPI's 24h cache, so a rerun costs ~0.
 * Stops before spending more than MAX_CREDITS. Prints a table; nothing is stored.
 */
import { CaptApiProvider, type CaptApiUsage } from "../server/providers/captapi";
import { ProviderError, type Platform } from "../server/providers/types";

const MAX_CREDITS = Number(process.env.CAPTAPI_PROBE_MAX_CREDITS ?? 40);

/** Public brand or public-figure accounts only. */
const TARGETS: Record<Platform, string> = {
  instagram: "natgeo",
  tiktok: "natgeo",
  youtube: "NatGeo",
  x: "NatGeo",
  linkedin: "williamhgates",
  threads: "natgeo",
  bluesky: "bsky.app",
  facebook: "natgeo",
  github: "torvalds",
};

interface Row {
  platform: Platform;
  profile: string;
  bio: string;
  link: string;
  list: string;
  credits: number;
  ms: number;
  note: string;
}

async function main() {
  const apiKey = process.env.CAPTAPI_KEY?.trim();
  if (!apiKey) throw new Error("CAPTAPI_KEY is not set (put it in .env)");
  const wanted = (process.argv.slice(2) as Platform[]).filter((p) => p in TARGETS);
  const platforms = wanted.length ? wanted : (Object.keys(TARGETS) as Platform[]);

  let spent = 0;
  const rows: Row[] = [];
  for (const platform of platforms) {
    if (spent >= MAX_CREDITS) {
      console.log(`Stopping: ${spent} credits spent (cap ${MAX_CREDITS}).`);
      break;
    }
    const usage: CaptApiUsage[] = [];
    const p = new CaptApiProvider({ apiKey, platform, pageSize: 5, onUsage: (u) => usage.push(u) });
    const row: Row = { platform, profile: "–", bio: "–", link: "–", list: "–", credits: 0, ms: 0, note: "" };
    const t0 = Date.now();
    try {
      const prof = await p.resolveProfile(TARGETS[platform]);
      row.profile = `${prof.username}${prof.fullName ? ` (${prof.fullName})` : ""}${prof.isPrivate ? " [private]" : ""}`;
      row.bio = prof.bio ? `yes, ${prof.bio.length} chars` : "no";
      row.link = prof.externalUrl ? "yes" : "no";
      try {
        if (platform === "tiktok" || platform === "github") {
          const page = await p.getFollowingPage(prof.externalId, null);
          row.list = `following: ${page.items.length}${page.complete ? "" : " (partial)"}${page.nextCursor ? ", more" : ""}`;
        } else {
          const page = await p.getRecentPostsPage(prof.externalId, null);
          const captioned = page.items.filter((x) => x.caption).length;
          row.list = `posts: ${page.items.length}, ${captioned} with text`;
        }
      } catch (e) {
        row.list = e instanceof ProviderError ? `(${e.kind})` : "(error)";
      }
    } catch (e) {
      row.note = e instanceof ProviderError ? `${e.kind}: ${e.message}` : String(e);
    }
    row.ms = Date.now() - t0;
    row.credits = usage.reduce((n, u) => n + (u.credits ?? 0), 0);
    if (usage.some((u) => u.credits === null)) row.note = `${row.note} credits header missing`.trim();
    if (usage.some((u) => u.cacheHit)) row.note = `${row.note} cache hit`.trim();
    spent += row.credits;
    rows.push(row);
    console.log(`${platform}: done (${row.credits} credits, ${row.ms} ms)`);
  }

  console.log();
  console.table(rows);
  console.log(`Total credits: ${spent}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
