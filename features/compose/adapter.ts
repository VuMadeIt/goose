/**
 * What the compose UI needs from the outside world. Production uses HTTP; dev routes and
 * tests use the fixture adapter in ./dev. Swapping adapters never changes the UI.
 */
import type { DiscoveryGoal, DiscoveryResult, ApprovedDraft } from "@/shared/contracts";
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
  /** Resolves once discovery has finished (completed, partial, empty or cancelled). */
  discover(goal: DiscoveryGoal): Promise<DiscoveryResult>;
  release(body: ReleaseRequestBody): Promise<{ bottleId: string }>;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { message?: string }).message ?? `Request failed (${res.status})`);
  return json as T;
}

/** Production adapter. Discovery polling follows L1's GET /api/discovery/:id. */
export function createHttpComposeAdapter(opts: { pollMs?: number; timeoutMs?: number } = {}): ComposeAdapter {
  const pollMs = opts.pollMs ?? 800;
  const timeoutMs = opts.timeoutMs ?? 75_000;
  return {
    chat: (req) => postJson("/api/goose/chat", req),
    async discover(goal) {
      const { runId } = await postJson<{ runId: string }>("/api/discovery", goal);
      const started = Date.now();
      for (;;) {
        const res = await fetch(`/api/discovery/${encodeURIComponent(runId)}`);
        if (!res.ok) throw new Error("Could not check on the search");
        const result = (await res.json()) as DiscoveryResult;
        if (result.status !== "running") return result;
        if (Date.now() - started > timeoutMs) throw new Error("The search took too long");
        await new Promise((r) => setTimeout(r, pollMs));
      }
    },
    release: (body) => postJson("/api/bottles/release", body),
  };
}
