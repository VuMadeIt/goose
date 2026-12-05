/**
 * Cross-instance relay for the scoped event bus, over Supabase Realtime Broadcast.
 *
 * Browsers never talk to Realtime: they keep the SSE stream (/api/deliveries/events), which is
 * authorized by the session cookie and filtered by scope on the server. Server instances relay
 * events to each other:
 *   - publish: one REST call to /realtime/v1/api/broadcast with one message per scope member
 *   - receive: each instance joins the topics of the people it currently streams to
 *
 * Channels are private: joining needs a token that passes RLS on realtime.messages, and there are
 * no policies for anon/authenticated, so only the service role can join. Topic names are an HMAC
 * of the profile/guest id, so they can't be derived from ids that appear in API responses.
 * Server-only: uses the service-role key.
 */
import { createClient } from "@supabase/supabase-js";
import type { GooseEvent } from "@/shared/contracts";
import { hmac } from "./tokens";

export const RELAY_EVENT = "goose";
export type RelayMessage = { origin: string; event: GooseEvent };

export interface EventRelay {
  /** Sends the event to every scope member's topic. Resolves when the broker accepted it. */
  publish(scopeIds: string[], msg: RelayMessage): Promise<void>;
  /** Starts receiving messages for one person's topic. Reference-counted; call the result to leave. */
  join(scopeId: string): () => void;
  /** The single handler that receives every joined topic's messages. */
  onMessage(fn: (msg: RelayMessage) => void): void;
}

export const topicFor = (secret: string, scopeId: string) => `goose:inbox:${hmac(secret, `realtime:${scopeId}`).slice(0, 32)}`;

/** Refcounted topic membership shared by the relays. */
abstract class TopicRelay implements EventRelay {
  private handler: (msg: RelayMessage) => void = () => {};
  private counts = new Map<string, number>();

  constructor(protected topic: (scopeId: string) => string) {}

  abstract publish(scopeIds: string[], msg: RelayMessage): Promise<void>;
  protected abstract open(topic: string): void;
  protected abstract close(topic: string): void;

  onMessage(fn: (msg: RelayMessage) => void) {
    this.handler = fn;
  }
  protected deliver(msg: RelayMessage) {
    this.handler(msg);
  }

  join(scopeId: string) {
    const t = this.topic(scopeId);
    const n = this.counts.get(t) ?? 0;
    this.counts.set(t, n + 1);
    if (n === 0) this.open(t);
    let left = false;
    return () => {
      if (left) return;
      left = true;
      const m = (this.counts.get(t) ?? 1) - 1;
      if (m > 0) return void this.counts.set(t, m);
      this.counts.delete(t);
      this.close(t);
    };
  }

  /** Test helper. */
  joinedTopics() {
    return [...this.counts.keys()];
  }
}

/** The subset of the supabase-js client this relay uses (lets tests pass a fake). */
export type RealtimeClientLike = {
  channel(topic: string, opts: { config: { private: boolean; broadcast?: { self?: boolean } } }): RealtimeChannelLike;
  removeChannel(ch: RealtimeChannelLike): unknown;
};
export type RealtimeChannelLike = {
  on(type: "broadcast", filter: { event: string }, cb: (m: { payload: unknown }) => void): RealtimeChannelLike;
  subscribe(cb?: (status: string, err?: Error) => void): unknown;
};

type SupabaseRelayOptions = {
  url: string;
  serviceKey: string;
  topicSecret: string;
  client?: RealtimeClientLike;
  fetch?: typeof fetch;
  log?: (msg: string, err?: unknown) => void;
};

export class SupabaseRealtimeRelay extends TopicRelay {
  private channels = new Map<string, RealtimeChannelLike>();
  private client: RealtimeClientLike;
  private fetcher: typeof fetch;
  private log: (msg: string, err?: unknown) => void;

  constructor(private opts: SupabaseRelayOptions) {
    super((id) => topicFor(opts.topicSecret, id));
    this.client =
      opts.client ??
      (createClient(opts.url, opts.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) as unknown as RealtimeClientLike);
    this.fetcher = opts.fetch ?? fetch;
    this.log = opts.log ?? ((m, e) => console.warn(`[realtime] ${m}`, e ?? ""));
  }

  async publish(scopeIds: string[], msg: RelayMessage) {
    const topics = [...new Set(scopeIds.map(this.topic))];
    if (!topics.length) return;
    const res = await this.fetcher(`${this.opts.url.replace(/\/$/, "")}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: this.opts.serviceKey, authorization: `Bearer ${this.opts.serviceKey}` },
      body: JSON.stringify({ messages: topics.map((topic) => ({ topic, event: RELAY_EVENT, payload: msg, private: true })) }),
    });
    if (!res.ok) throw new Error(`realtime broadcast failed: ${res.status} ${await res.text().catch(() => "")}`);
  }

  protected open(topic: string) {
    const ch = this.client
      .channel(topic, { config: { private: true, broadcast: { self: false } } })
      .on("broadcast", { event: RELAY_EVENT }, ({ payload }) => {
        const msg = payload as Partial<RelayMessage> | null;
        if (msg && typeof msg.origin === "string" && msg.event && typeof msg.event === "object") this.deliver(msg as RelayMessage);
      });
    ch.subscribe((status, err) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") this.log(`channel ${status.toLowerCase()} (live events fall back to refetching)`, err);
    });
    this.channels.set(topic, ch);
  }

  protected close(topic: string) {
    const ch = this.channels.get(topic);
    this.channels.delete(topic);
    if (ch) void Promise.resolve(this.client.removeChannel(ch)).catch((e) => this.log("removeChannel failed", e));
  }
}

/**
 * In-process broker for tests: every relay created from one hub behaves like a server instance
 * connected to the same Realtime project.
 */
export class LocalRelayHub {
  private relays = new Set<LocalRelay>();
  readonly sent: Array<{ topic: string; msg: RelayMessage }> = [];

  relay(topic: (scopeId: string) => string = (id) => `t:${id}`) {
    const r = new LocalRelay(this, topic);
    this.relays.add(r);
    return r;
  }

  /** Delivers asynchronously, like a network broker. */
  async broadcast(topic: string, msg: RelayMessage) {
    this.sent.push({ topic, msg });
    await Promise.resolve();
    for (const r of this.relays) r.receive(topic, msg);
  }
}

class LocalRelay extends TopicRelay {
  private open_ = new Set<string>();
  constructor(private hub: LocalRelayHub, topic: (scopeId: string) => string) {
    super(topic);
  }
  async publish(scopeIds: string[], msg: RelayMessage) {
    for (const t of new Set(scopeIds.map(this.topic))) await this.hub.broadcast(t, msg);
  }
  protected open(topic: string) {
    this.open_.add(topic);
  }
  protected close(topic: string) {
    this.open_.delete(topic);
  }
  receive(topic: string, msg: RelayMessage) {
    if (this.open_.has(topic)) this.deliver(msg);
  }
}
