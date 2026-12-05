import { z } from "zod";
import { researchMatch, type ResearchStep } from "@/server/goose-chat/match-research";
import { CaptApiProvider, type CaptApiUsage } from "@/server/providers/captapi";
import { otherAccountsReader } from "@/server/providers/captapi-research";
import { fetchLinkedPage } from "@/server/discovery/swarm/link";
import type { Candidate } from "@/shared/contracts";

const Body = z.object({ handle: z.string().min(1).max(60), goal: z.string().max(400).optional() });

/**
 * Dev-only (404 in production): runs the real "Research this match" on any public Instagram handle,
 * as if that person were on your shortlist. Instagram is read through CaptAPI (HikerAPI stays off),
 * plus the linked page and the CaptAPI other-accounts step. Streams each step, then the result and
 * the credits spent. For trying the CaptAPI trial locally; nothing is stored.
 */
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });
  const apiKey = process.env.CAPTAPI_KEY?.trim();
  if (!apiKey) return Response.json({ error: "CAPTAPI_KEY is not set" }, { status: 503 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "handle is required" }, { status: 400 });
  const handle = parsed.data.handle.trim().replace(/^@/, "");

  const usage: CaptApiUsage[] = [];
  const onUsage = (u: CaptApiUsage) => usage.push(u);
  const provider = new CaptApiProvider({ apiKey, platform: "instagram", pageSize: 12, onUsage });
  // A stand-in shortlist entry, labeled as a dev test (never shown outside this page).
  const candidate: Candidate = {
    candidateRowId: "dev-test",
    ref: { kind: "external", platform: "instagram", externalId: handle },
    displayLabel: `Dev test: @${handle}`,
    paths: [],
    evidence: [],
    relevance: 0, routeStrength: 0, confidence: 0, isStrong: false, missingSignals: [],
    explanation: "Dev test: typed in by hand, not found by Goose",
    deliveryChannel: "forwarded",
  };

  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      async start(controller) {
        const send = (line: unknown) => controller.enqueue(enc.encode(JSON.stringify(line) + "\n"));
        const t0 = Date.now();
        try {
          const result = await researchMatch(
            { kind: "profile", profileId: "dev-tester" },
            { runId: "dev", candidateRowId: "dev-test", goal: parsed.data.goal },
            {
              findCandidate: async () => candidate,
              provider,
              fetchLink: (url) => fetchLinkedPage(url),
              gooseProfile: async () => null,
              otherAccounts: otherAccountsReader({ apiKey, onUsage }),
              onStep: (step: ResearchStep) => send({ type: "step", step }),
            },
          );
          send({ type: "result", result, credits: usage.reduce((n, u) => n + (u.credits ?? 0), 0), calls: usage.map((u) => `${u.path.replace("/v1/", "")} (${u.credits ?? "?"})`), ms: Date.now() - t0 });
        } catch (e) {
          send({ type: "error", message: e instanceof Error ? e.message : "Research failed" });
        }
        controller.close();
      },
    }),
    { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } },
  );
}
