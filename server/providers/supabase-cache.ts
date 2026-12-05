import type { SupabaseClient } from "@supabase/supabase-js";
import type { CacheStore } from "./cache";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * `provider_cache` as the shared CacheStore. Keys come from `cacheKey()`
 * (`platform:account:dataType:cursor`). Values are already-normalized provider records, never
 * raw media. A cache read or write failure is a miss, never a failed run.
 */
export class SupabaseCacheStore implements CacheStore {
  constructor(
    private readonly db: SupabaseClient,
    private readonly ttlMs = DAY_MS,
  ) {}

  private static parse(key: string) {
    const [platform = "", accountId = "", dataType = "", ...rest] = key.split(":");
    return { platform, account_id: accountId, data_type: dataType, cursor: rest.join(":") };
  }

  async get(key: string) {
    const k = SupabaseCacheStore.parse(key);
    const { data, error } = await this.db
      .from("provider_cache")
      .select("payload_summary,fetched_at")
      .eq("platform", k.platform)
      .eq("account_id", k.account_id)
      .eq("data_type", k.data_type)
      .eq("cursor", k.cursor)
      .maybeSingle();
    if (error || !data) return null;
    return { value: data.payload_summary as unknown, fetchedAt: Date.parse(data.fetched_at) };
  }

  async set(key: string, value: unknown, fetchedAt: number) {
    const row = { ...SupabaseCacheStore.parse(key), payload_summary: value, fetched_at: new Date(fetchedAt).toISOString(), expires_at: new Date(fetchedAt + this.ttlMs).toISOString() };
    await this.db.from("provider_cache").upsert(row, { onConflict: "platform,account_id,data_type,cursor" });
  }

  async delete(key: string) {
    const k = SupabaseCacheStore.parse(key);
    await this.db.from("provider_cache").delete().eq("platform", k.platform).eq("account_id", k.account_id).eq("data_type", k.data_type).eq("cursor", k.cursor);
  }
}
