/**
 * First-hour HikerAPI feasibility check (spec §5.1) on consenting public test accounts. Prints
 * counts, ids, pagination and latency only, never bios or captions.
 *   HIKERAPI_ACCESS_KEY=… pnpm exec tsx server/providers/feasibility.ts --consent handle1 handle2
 * `--consent` confirms each account's owner agreed. At most 3 accounts and 3 pages per list.
 */
import { HikerApiProvider } from "./hikerapi";
import { ProviderError, type ProviderPage } from "./types";

const MAX_ACCOUNTS = 3;
const MAX_PAGES = 3;

async function timed<T>(f: () => Promise<T>, lat: number[]): Promise<T> {
  const t = performance.now();
  try {
    return await f();
  } finally {
    lat.push(Math.round(performance.now() - t));
  }
}

async function list(fetch: (c: string | null) => Promise<ProviderPage<{ externalId: string }>>, lat: number[]) {
  const sizes: number[] = [];
  const ids = new Set<string>();
  let cursor: string | null = null;
  let complete = true;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page: ProviderPage<{ externalId: string }> = await timed(() => fetch(cursor), lat);
    sizes.push(page.items.length);
    page.items.forEach((x) => ids.add(x.externalId));
    complete &&= page.complete;
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  return { pageSizes: sizes, unique: ids.size, morePages: cursor !== null, providerSaysComplete: complete, ids };
}

async function main() {
  const args = process.argv.slice(2);
  const handles = args.filter((a) => !a.startsWith("--")).slice(0, MAX_ACCOUNTS);
  const key = process.env.HIKERAPI_ACCESS_KEY;
  if (!args.includes("--consent") || !handles.length || !key) {
    console.error("Usage: HIKERAPI_ACCESS_KEY=… tsx server/providers/feasibility.ts --consent <handle> [handle…] (owners must have agreed)");
    process.exit(1);
  }
  const provider = new HikerApiProvider({ accessKey: key });
  const report = [];
  for (const handle of handles) {
    const lat: number[] = [];
    try {
      const self = await timed(() => provider.resolveProfile(handle), lat);
      const again = await timed(() => provider.getProfile(self.externalId), lat);
      if (self.isPrivate) {
        report.push({ handle, private: true, requests: lat.length });
        continue;
      }
      const followers = await list((c) => provider.getFollowersPage(self.externalId, c), lat);
      const following = await list((c) => provider.getFollowingPage(self.externalId, c), lat);
      const mutualIds = [...followers.ids].filter((id) => following.ids.has(id));
      const sample = await Promise.all(mutualIds.slice(0, 5).map((id) => timed(() => provider.getProfile(id), lat).catch(() => null)));
      const posts = await timed(() => provider.getRecentPostsPage(self.externalId, null), lat).catch(() => null);
      report.push({
        handle,
        stableId: self.externalId === again.externalId && /^\d+$/.test(self.externalId),
        followers: { ...followers, ids: undefined },
        following: { ...following, ids: undefined },
        mutualsInFetchedPages: mutualIds.length,
        sampledMutualBios: { sampled: sample.length, withBio: sample.filter((s) => s?.bio).length },
        recentPostsPage: posts ? { size: posts.items.length, captions: posts.items.filter((p) => p.caption).length } : null,
        requests: lat.length,
        latencyMs: { avg: Math.round(lat.reduce((a, b) => a + b, 0) / lat.length), max: Math.max(...lat) },
      });
    } catch (e) {
      report.push({ handle, error: e instanceof ProviderError ? `${e.kind} (${e.statusCode ?? "-"}, billable: ${e.billable})` : String(e), requests: lat.length });
    }
  }
  console.log(JSON.stringify(report, null, 2));
  console.log("Check the HikerAPI dashboard for the actual charge of these requests.");
}

void main();
