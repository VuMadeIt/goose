import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { ProviderError, type ProviderPage, type ProviderPost, type ProviderProfile, type SocialProvider } from "./types";

/**
 * Demo-day fallback (spec §12): a labeled cached copy of live HikerAPI responses from a rehearsal
 * run on the consenting demo accounts. Recorded with `GOOSE_PROVIDER_RECORD=<file>`, replayed with
 * `GOOSE_PROVIDER_SNAPSHOT=<file>` only when live research is unreachable, and always disclosed in
 * the run's limitations. It holds public profile data, so keep the file out of git and delete it
 * after the demo.
 */
export const ProviderSnapshot = z.object({
  version: z.literal(1),
  capturedAt: z.string(),
  responses: z.record(z.string(), z.unknown()),
});
export type ProviderSnapshot = z.infer<typeof ProviderSnapshot>;

type Method = "resolveProfile" | "getProfile" | "getFollowersPage" | "getFollowingPage" | "getRecentPostsPage";
const key = (m: Method, arg: string, cursor: string | null = null) => `${m}:${arg}:${cursor ?? ""}`;
const handle = (h: string) => h.replace(/^@/, "").toLowerCase();

export class SnapshotProvider implements SocialProvider {
  readonly name = "export" as const;
  readonly isFixture = false;
  constructor(readonly snapshot: ProviderSnapshot) {}

  static fromFile(path: string) {
    return new SnapshotProvider(ProviderSnapshot.parse(JSON.parse(readFileSync(path, "utf8"))));
  }

  get capturedAt() {
    return this.snapshot.capturedAt;
  }

  private get<T>(k: string): Promise<T> {
    if (!Object.hasOwn(this.snapshot.responses, k)) return Promise.reject(new ProviderError("unavailable", "Not in the cached copy"));
    return Promise.resolve(structuredClone(this.snapshot.responses[k]) as T);
  }

  resolveProfile(h: string) {
    return this.get<ProviderProfile>(key("resolveProfile", handle(h)));
  }
  getProfile(id: string) {
    return this.get<ProviderProfile>(key("getProfile", id));
  }
  getFollowersPage(id: string, cursor: string | null) {
    return this.get<ProviderPage<ProviderProfile>>(key("getFollowersPage", id, cursor));
  }
  getFollowingPage(id: string, cursor: string | null) {
    return this.get<ProviderPage<ProviderProfile>>(key("getFollowingPage", id, cursor));
  }
  getRecentPostsPage(id: string, cursor: string | null) {
    return this.get<ProviderPage<ProviderPost>>(key("getRecentPostsPage", id, cursor));
  }
}

/** Wraps the live provider and keeps every successful response, adding to `file` if given. */
export class RecordingProvider implements SocialProvider {
  readonly name: SocialProvider["name"];
  readonly isFixture: boolean;
  private readonly responses: Record<string, unknown>;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly inner: SocialProvider,
    private readonly file: string | null = null,
    private readonly clock: () => Date = () => new Date(),
  ) {
    this.name = inner.name;
    this.isFixture = inner.isFixture;
    this.responses = file && existsSync(file) ? ProviderSnapshot.parse(JSON.parse(readFileSync(file, "utf8"))).responses : {};
  }

  toSnapshot(): ProviderSnapshot {
    return { version: 1, capturedAt: this.clock().toISOString(), responses: structuredClone(this.responses) };
  }

  flush() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    if (this.file) writeFileSync(this.file, JSON.stringify(this.toSnapshot()));
  }

  private async rec<T>(k: string, f: () => Promise<T>): Promise<T> {
    const v = await f();
    this.responses[k] = structuredClone(v);
    if (this.file && !this.flushTimer) this.flushTimer = setTimeout(() => this.flush(), 500);
    return v;
  }

  resolveProfile(h: string) {
    return this.rec(key("resolveProfile", handle(h)), () => this.inner.resolveProfile(h));
  }
  getProfile(id: string) {
    return this.rec(key("getProfile", id), () => this.inner.getProfile(id));
  }
  getFollowersPage(id: string, cursor: string | null) {
    return this.rec(key("getFollowersPage", id, cursor), () => this.inner.getFollowersPage(id, cursor));
  }
  getFollowingPage(id: string, cursor: string | null) {
    return this.rec(key("getFollowingPage", id, cursor), () => this.inner.getFollowingPage(id, cursor));
  }
  getRecentPostsPage(id: string, cursor: string | null) {
    return this.rec(key("getRecentPostsPage", id, cursor), () => this.inner.getRecentPostsPage(id, cursor));
  }
}
