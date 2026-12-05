/**
 * What the compose UI needs from the outside world. Production uses HTTP; dev routes and
 * tests use the fixture adapter in ./dev. Swapping adapters never changes the UI.
 */
import type { DiscoveryGoal, DiscoveryResult, ApprovedDraft, GooseEvent } from "@/shared/contracts";
import type { ExpiryChoice } from "@/server/bottles/expiry";
import type { GooseChatRequest, GooseChatTurn } from "@/server/goose-chat/schema";

export type ReleaseRequestBody = {
  draft: ApprovedDraft;
  selectedCandidateRowIds: string[];
  expiry: ExpiryChoice;
  idempotencyKey: string;
};

export interface ComposeAdapter {
  chat(req: GooseChatRequest): Promise<GooseChatTurn>;
  /**
   * Resolves once discovery has finished (completed, partial, empty or cancelled). `onEvent` gets
   * the run's real `discovery.*` events as they happen (the islands' swarm animation).
   */
  discover(goal: DiscoveryGoal, opts?: { onEvent?: (e: GooseEvent) => void }): Promise<DiscoveryResult>;
  release(body: ReleaseRequestBody): Promise<{ bottleId: string }>;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Bottle routes send { error, message }; auth/delivery routes send { error: { code, message } }.
    const j = json as { message?: string; error?: { message?: string } | string };
    throw new Error(j.message ?? (typeof j.error === "object" ? j.error?.message : undefined) ?? `Request failed (${res.status})`);
  }
  return json as T;
}

/**
 * HTTP adapter. Discovery polling follows L1's POST /api/discovery + GET /api/discovery/:id.
 * `discovery: "dev"` uses the dev-only fixture stand-in (/api/bottles/dev/discover) until L1 lands.
 */
export function createHttpComposeAdapter(opts: { pollMs?: number; timeoutMs?: number; discovery?: "api" | "dev" } = {}): ComposeAdapter {
  const pollMs = opts.pollMs ?? 800;
  const timeoutMs = opts.timeoutMs ?? 75_000;
  return {
    chat: (req) => postJson("/api/goose/chat", req),
    async discover(goal, discoverOpts) {
      if (opts.discovery === "dev") return postJson<DiscoveryResult>("/api/bottles/dev/discover", goal);
      const { runId } = await postJson<{ runId: string }>("/api/discovery", goal);
      // Events are presentation only: polling below decides when the search is done.
      const onEvent = discoverOpts?.onEvent;
      const es = onEvent && typeof EventSource !== "undefined" ? new EventSource(`/api/discovery/${encodeURIComponent(runId)}/events`) : null;
      es?.addEventListener("discovery", (m) => {
        try {
          onEvent!(JSON.parse((m as MessageEvent).data) as GooseEvent);
        } catch {
          /* ignore a malformed event */
        }
      });
      const started = Date.now();
      try {
        for (;;) {
          const res = await fetch(`/api/discovery/${encodeURIComponent(runId)}`);
          if (!res.ok) throw new Error("Could not check on the search");
          const result = (await res.json()) as DiscoveryResult;
          if (result.status !== "running") return result;
          if (Date.now() - started > timeoutMs) throw new Error("The search took too long");
          await new Promise((r) => setTimeout(r, pollMs));
        }
      } finally {
        // Let the last events (completed counts) arrive before closing.
        if (es) setTimeout(() => es.close(), 1500);
      }
    },
    release: (body) => postJson("/api/bottles/release", body),
  };
}
