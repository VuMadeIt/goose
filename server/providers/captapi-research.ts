/**
 * Other public accounts for "Research this match" (CaptAPI trial).
 *
 * Starts from what the person published themselves: the link in their Instagram bio and any profile
 * URLs written in the bio. A Linktree link is opened through CaptAPI to read the accounts listed on
 * it; any other page (a personal site, another link-in-bio service) is read with the SSRF-guarded
 * page fetcher and its profile links are used. Then up to
 * `maxAccounts` of those accounts are read in parallel: their bio and a few recent post captions.
 * Nothing is stored; the caller only gets text to summarize.
 */
import { CaptApiProvider, isLinktreeUrl, linktreeLinks, platformFromUrl, profileUrl, type CaptApiUsage } from "./captapi";
import { fetchLinkedPage } from "@/server/discovery/swarm/link";
import type { Platform } from "./types";

export interface OtherAccount {
  platform: Platform;
  handle: string;
  /** Their public profile URL. */
  url: string;
  bio: string | null;
  captions: string[];
}

export interface OtherAccountsOptions {
  apiKey: string;
  /** Accounts read per person (default 2). Each costs about 1 credit + 2-3 for posts. */
  maxAccounts?: number;
  /** Captions kept per account (default 5). */
  postsPerAccount?: number;
  /** Whole lookup, Linktree included (default 40 s; fresh CaptAPI calls take 20-30 s). */
  timeoutMs?: number;
  /** Platforms already read elsewhere (default: Instagram, which HikerAPI covers). */
  skip?: Platform[];
  onUsage?: (u: CaptApiUsage) => void;
  fetchImpl?: typeof fetch;
  /** Reads a non-Linktree page's links (default: the SSRF-guarded fetchLinkedPage). Null = don't. */
  fetchPage?: ((url: string) => Promise<{ links?: string[] }>) | null;
}

export type OtherAccountsReader = (person: { bio: string | null; externalUrl: string | null }) => Promise<OtherAccount[]>;

const URL_IN_TEXT = /\b(?:https?:\/\/)?(?:www\.)?(?:tiktok\.com|youtube\.com|x\.com|twitter\.com|linkedin\.com|threads\.net|threads\.com|bsky\.app|facebook\.com|github\.com|linktr\.ee)\/[^\s,)]+/gi;

export function otherAccountsReader(opts: OtherAccountsOptions): OtherAccountsReader {
  const max = opts.maxAccounts ?? 2;
  const perAccount = opts.postsPerAccount ?? 5;
  const skip = new Set<Platform>(opts.skip ?? ["instagram"]);
  const shared = { apiKey: opts.apiKey, onUsage: opts.onUsage, fetchImpl: opts.fetchImpl };

  const lookup = async (person: { bio: string | null; externalUrl: string | null }): Promise<OtherAccount[]> => {
    const seeds = [person.externalUrl, ...((person.bio ?? "").match(URL_IN_TEXT) ?? [])].filter((x): x is string => !!x);
    const urls: string[] = [];
    const fetchPage = opts.fetchPage === undefined ? (u: string) => fetchLinkedPage(u) : opts.fetchPage;
    for (const s of seeds) {
      if (isLinktreeUrl(s)) urls.push(...(await linktreeLinks(s, shared).catch(() => [])));
      else if (platformFromUrl(s)) urls.push(s);
      // A personal site or another link-in-bio page: use the profile links on it.
      else if (fetchPage) urls.push(...((await fetchPage(s).catch(() => null))?.links ?? []));
    }
    const seen = new Set<string>();
    const targets = urls.flatMap((u) => {
      const t = platformFromUrl(u);
      if (!t || skip.has(t.platform)) return [];
      // One account per platform: the first one the person listed.
      if (seen.has(t.platform)) return [];
      seen.add(t.platform);
      return [t];
    }).slice(0, max);

    const read = await Promise.all(
      targets.map(async ({ platform, handle }): Promise<OtherAccount | null> => {
        const p = new CaptApiProvider({ ...shared, platform, pageSize: perAccount });
        const profile = await p.resolveProfile(handle).catch(() => null);
        if (!profile || profile.isPrivate) return null;
        const posts = await p.getRecentPostsPage(profile.externalId, null).catch(() => null);
        const captions = (posts?.items ?? []).map((x) => x.caption).filter((c): c is string => !!c).slice(0, perAccount);
        return profile.bio || captions.length ? { platform, handle: profile.username, url: profileUrl(platform, profile.username), bio: profile.bio, captions } : null;
      }),
    );
    return read.filter((a): a is OtherAccount => !!a);
  };

  return async (person) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<OtherAccount[]>((resolve) => {
      timer = setTimeout(() => resolve([]), opts.timeoutMs ?? 40_000);
    });
    try {
      return await Promise.race([lookup(person).catch(() => []), timeout]);
    } finally {
      clearTimeout(timer);
    }
  };
}

/** On only with CAPTAPI_KEY and GOOSE_CAPTAPI_RESEARCH=1. */
export function otherAccountsFromEnv(env: Record<string, string | undefined> = process.env): OtherAccountsReader | null {
  const apiKey = env.CAPTAPI_KEY?.trim();
  return apiKey && env.GOOSE_CAPTAPI_RESEARCH === "1" ? otherAccountsReader({ apiKey }) : null;
}

export const PLATFORM_LABEL: Record<Platform, string> = {
  instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", x: "X", linkedin: "LinkedIn",
  threads: "Threads", bluesky: "Bluesky", facebook: "Facebook", github: "GitHub",
};
