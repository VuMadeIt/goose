import type { SupabaseClient } from "@supabase/supabase-js";
import { ProviderError, type ProviderPage, type ProviderProfile, type SocialProvider } from "./types";

/**
 * Permitted relationship import (spec §5.1 step 1): the sender's own followers/following from an
 * authorized export, a manual list, or HikerAPI's public lists. first_degree = followers ∩ following.
 * These are suggested acquaintances (observed mutuals), never friendships. Only usernames, stable
 * ids and public bios are kept.
 */
export interface ImportedAccount {
  externalId: string;
  username: string;
  bio: string | null;
}

export interface ImportResult {
  self: { externalId: string; username: string };
  firstDegree: ImportedAccount[];
  provenance: "export" | "manual" | "hikerapi";
  complete: boolean;
  requests: number;
  limitations: string[];
}

export const IMPORT_LIMITS = { maxListEntries: 10_000, maxFirstDegree: 2_000, maxManual: 200, maxProviderPagesPerList: 10 } as const;

const USERNAME = /^[a-z0-9._]{1,30}$/;
export const normalizeUsername = (raw: string) => {
  const u = raw.trim().replace(/^@/, "").toLowerCase();
  return USERNAME.test(u) ? u : null;
};

const fromHref = (href: unknown) => {
  if (typeof href !== "string") return null;
  try {
    const u = new URL(href);
    if (!/(^|\.)instagram\.com$/.test(u.hostname)) return null;
    return u.pathname.split("/").filter(Boolean).at(-1) ?? null;
  } catch {
    return null;
  }
};

/**
 * Usernames from an Instagram "Download your information" followers/following JSON (either the
 * array form or `{ relationships_following: [...] }`), or a plain array of usernames.
 */
export function parseExportList(raw: unknown): string[] {
  const entries: unknown[] = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? Object.values(raw).filter(Array.isArray).flat() : [];
  const out = new Set<string>();
  for (const e of entries.slice(0, IMPORT_LIMITS.maxListEntries)) {
    let name: string | null = null;
    if (typeof e === "string") name = e;
    else if (e && typeof e === "object") {
      const o = e as { title?: unknown; string_list_data?: Array<{ value?: unknown; href?: unknown }> };
      const sld = Array.isArray(o.string_list_data) ? o.string_list_data[0] : undefined;
      name = (typeof sld?.value === "string" && sld.value) || (typeof o.title === "string" && o.title) || fromHref(sld?.href);
    }
    const u = name ? normalizeUsername(name) : null;
    if (u) out.add(u);
  }
  return [...out];
}

function intersect(followers: ImportedAccount[], following: ImportedAccount[], selfId: string) {
  const followed = new Set(following.map((a) => a.externalId));
  const seen = new Set<string>();
  return followers.filter((a) => a.externalId !== selfId && followed.has(a.externalId) && !seen.has(a.externalId) && seen.add(a.externalId));
}

const byUsername = (u: string): ImportedAccount => ({ externalId: u, username: u, bio: null });

export function importFromExport(handle: string, followersRaw: unknown, followingRaw: unknown): ImportResult {
  const self = normalizeUsername(handle);
  if (!self) throw new ProviderError("invalid_response", "Not a valid Instagram username.");
  const followers = parseExportList(followersRaw).map(byUsername);
  const following = parseExportList(followingRaw).map(byUsername);
  const all = intersect(followers, following, self);
  const limitations = ["Export lists have no stable Instagram ids, so accounts are matched by username."];
  if (all.length > IMPORT_LIMITS.maxFirstDegree) limitations.push(`Only the first ${IMPORT_LIMITS.maxFirstDegree} mutuals were kept.`);
  if (!followers.length || !following.length) limitations.push("One of the lists was empty or unreadable, so no mutuals could be found.");
  return { self: { externalId: self, username: self }, firstDegree: all.slice(0, IMPORT_LIMITS.maxFirstDegree), provenance: "export", complete: true, requests: 0, limitations };
}

export function importManual(handle: string, usernames: string[]): ImportResult {
  const self = normalizeUsername(handle);
  if (!self) throw new ProviderError("invalid_response", "Not a valid Instagram username.");
  const uniq = [...new Set(usernames.slice(0, IMPORT_LIMITS.maxManual).map(normalizeUsername).filter((u): u is string => !!u && u !== self))];
  return { self: { externalId: self, username: self }, firstDegree: uniq.map(byUsername), provenance: "manual", complete: true, requests: 0, limitations: ["Connections were added by hand and are unconfirmed."] };
}

async function collect(fetchPage: (cursor: string | null) => Promise<ProviderPage<ProviderProfile>>, counter: { n: number }) {
  const items: ProviderProfile[] = [];
  let cursor: string | null = null;
  let complete = true;
  for (let page = 0; ; page++) {
    if (page >= IMPORT_LIMITS.maxProviderPagesPerList) return { items, complete: false };
    counter.n++;
    const p = await fetchPage(cursor);
    items.push(...p.items);
    complete &&= p.complete;
    if (!p.nextCursor || items.length >= IMPORT_LIMITS.maxListEntries) return { items, complete: complete && !p.nextCursor };
    cursor = p.nextCursor;
  }
}

/** The sender's own public lists through the provider, page-capped, no retries. */
export async function importFromProvider(provider: SocialProvider, handle: string): Promise<ImportResult> {
  const name = normalizeUsername(handle);
  if (!name) throw new ProviderError("invalid_response", "Not a valid Instagram username.");
  const counter = { n: 1 };
  const self = await provider.resolveProfile(name);
  if (self.isPrivate) throw new ProviderError("private", "This account is private, so its lists can't be read. Use an export instead.");
  const toAccount = (p: ProviderProfile): ImportedAccount => ({ externalId: p.externalId, username: p.username, bio: p.bio });
  const followers = await collect((c) => provider.getFollowersPage(self.externalId, c), counter);
  const following = await collect((c) => provider.getFollowingPage(self.externalId, c), counter);
  const all = intersect(followers.items.map(toAccount), following.items.map(toAccount), self.externalId);
  const complete = followers.complete && following.complete;
  const limitations = complete ? [] : ["Instagram returned partial lists, so some mutuals may be missing."];
  if (all.length > IMPORT_LIMITS.maxFirstDegree) limitations.push(`Only the first ${IMPORT_LIMITS.maxFirstDegree} mutuals were kept.`);
  return { self: { externalId: self.externalId, username: self.username }, firstDegree: all.slice(0, IMPORT_LIMITS.maxFirstDegree), provenance: "hikerapi", complete, requests: counter.n, limitations };
}

export interface ImportStore {
  readonly persistent: boolean;
  save(profileId: string, result: ImportResult): Promise<void>;
}

/** Process-local stand-in; discovery doesn't read it. */
export class MemoryImportStore implements ImportStore {
  readonly persistent = false;
  readonly saved = new Map<string, ImportResult>();
  async save(profileId: string, result: ImportResult) {
    this.saved.set(profileId, result);
  }
}

/** Writes `external_profiles`, a claimed `goose_identities` row and observed `social_edges`. */
export class SupabaseImportStore implements ImportStore {
  readonly persistent = true;
  constructor(private readonly db: SupabaseClient) {}

  async save(profileId: string, r: ImportResult) {
    const accounts = [{ externalId: r.self.externalId, username: r.self.username, bio: null }, ...r.firstDegree];
    for (let i = 0; i < accounts.length; i += 500) {
      const rows = accounts.slice(i, i + 500).map((a) => ({ platform: "instagram", external_id: a.externalId, username: a.username, public_bio: a.bio?.slice(0, 500) ?? null }));
      const up = await this.db.from("external_profiles").upsert(rows, { onConflict: "platform,external_id", ignoreDuplicates: true });
      if (up.error) throw new Error(`external_profiles upsert failed: ${up.error.message}`);
    }
    const self = await this.db.from("external_profiles").select("id").eq("platform", "instagram").eq("external_id", r.self.externalId).single();
    if (self.error) throw new Error(`external_profiles lookup failed: ${self.error.message}`);
    const id = await this.db.from("goose_identities").upsert({ profile_id: profileId, external_profile_id: self.data.id }, { onConflict: "profile_id,external_profile_id", ignoreDuplicates: true });
    if (id.error) throw new Error(`goose_identities upsert failed: ${id.error.message}`);
    const observedAt = new Date().toISOString();
    for (let i = 0; i < r.firstDegree.length; i += 500) {
      const edges = r.firstDegree.slice(i, i + 500).map((a) => ({ platform: "instagram", source_external_id: r.self.externalId, target_external_id: a.externalId, relationship_type: "mutual", provenance: r.provenance, observed_at: observedAt }));
      const up = await this.db.from("social_edges").upsert(edges, { onConflict: "platform,source_external_id,target_external_id,relationship_type" });
      if (up.error) throw new Error(`social_edges upsert failed: ${up.error.message}`);
    }
  }
}
