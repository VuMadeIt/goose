import { z } from "zod";
import { discoveryActor } from "@/server/discovery/local/actor";
import { demoNetworkOn, runtimeForRun } from "@/server/discovery/local/runtime";
import { researchMatch, ResearchNotFound, type MatchResearchResult, type ResearchStep } from "@/server/goose-chat/match-research";

const Body = z.object({ runId: z.string().min(1), candidateRowId: z.string().min(1), goal: z.string().max(2000).optional(), peek: z.boolean().optional() });

/** Fresh looks per sender per hour (saved ones don't count): for people you're about to message, not browsing. */
const WINDOW_MS = 60 * 60 * 1000;
const PER_WINDOW = Math.max(1, Number(process.env.GOOSE_RESEARCH_PER_HOUR) || 60);
/**
 * A finished look is kept in memory for this sender only, so opening the same person again is
 * instant (and costs no provider or model calls). Only the summary is kept, never raw posts.
 */
const CACHE_MS = 6 * 60 * 60 * 1000;
const g = globalThis as typeof globalThis & { __gooseResearch?: Map<string, number[]>; __gooseResearchCache?: Map<string, { at: number; result: MatchResearchResult }> };

/**
 * POST /api/goose/research → a deeper look at one person on the sender's own shortlist:
 * summary, common ground and an opener, plus which kinds of sources were read (never raw posts).
 * With `Accept: application/x-ndjson` the response streams each real step as it runs
 * (`{"type":"step",...}`), then `{"type":"result",...}` or `{"type":"error",...}`.
 */
export async function POST(req: Request) {
  const actor = await discoveryActor(req);
  if (!actor || actor.kind !== "profile") return Response.json({ error: "unauthorized", message: "sign in to continue" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid", message: "runId and candidateRowId are required" }, { status: 400 });
  const stream = (req.headers.get("accept") ?? "").includes("application/x-ndjson");

  const rt = await runtimeForRun(actor, parsed.data.runId);
  if (!rt) return Response.json({ error: "not_found", message: "That search isn't yours or has expired." }, { status: 404 });

  g.__gooseResearchCache ??= new Map();
  const key = `${actor.profileId}:${parsed.data.runId}:${parsed.data.candidateRowId}`;
  const now = Date.now();
  for (const [k, v] of g.__gooseResearchCache) if (now - v.at > CACHE_MS) g.__gooseResearchCache.delete(k);
  const hit = g.__gooseResearchCache.get(key);
  if (hit) {
    const result = { ...hit.result, cached: true };
    return stream ? ndjson(async (send) => send({ type: "result", result })) : Response.json(result);
  }
  // `peek`: only a saved look, never a new one (the card shows it again when reopened).
  if (parsed.data.peek) return new Response(null, { status: 204 });

  g.__gooseResearch ??= new Map();
  const recent = (g.__gooseResearch.get(actor.profileId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= PER_WINDOW) return Response.json({ error: "busy", message: "That's a lot of research for one hour. Try again a bit later." }, { status: 429 });
  g.__gooseResearch.set(actor.profileId, [...recent, now]);

  const run = async (onStep?: (s: ResearchStep) => void) => {
    const { getAuthContext } = await import("@/server/auth/context");
    const repos = (await getAuthContext()).repos;
    const result = await researchMatch(actor, parsed.data, {
      findCandidate: async (a, runId, id) => (await rt.service.find(a, runId))?.result.candidates.find((c) => c.candidateRowId === id) ?? null,
      provider: rt.provider,
      fetchLink: rt.fetchLink,
      labelDemo: !demoNetworkOn(),
      gooseProfile: async (profileId) => {
        const p = await repos.profiles.get(profileId);
        return p ? { bio: p.bio, interests: p.interests } : null;
      },
      linkForProfile: async (profileId) => {
        const handle = (await repos.profiles.get(profileId))?.instagramHandle;
        if (!handle || !rt.provider) return null;
        // Demo network: the link from their real bio. Live: one provider lookup of their public profile.
        if (rt.provider.isFixture) return (await import("@/shared/fixtures/demo-network")).DEMO_PUBLIC_LINKS[handle] ?? null;
        return (await rt.provider.resolveProfile(handle)).externalUrl;
      },
      nameOf: async (profileId) => (await repos.profiles.get(profileId))?.displayName.split(/\s+/)[0] ?? null,
      // CaptAPI trial, off unless GOOSE_CAPTAPI_RESEARCH=1 (never on the demo network's fixture provider).
      otherAccounts: rt.provider?.isFixture ? null : (await import("@/server/providers/captapi-research")).otherAccountsFromEnv(),
      onStep,
    });
    g.__gooseResearchCache!.set(key, { at: Date.now(), result });
    return result;
  };

  if (stream) {
    return ndjson(async (send) => {
      try {
        send({ type: "result", result: await run((step) => send({ type: "step", step })) });
      } catch (e) {
        if (!(e instanceof ResearchNotFound)) console.warn("[goose-research] failed");
        send({ type: "error", message: e instanceof ResearchNotFound ? e.message : "Research didn't work this time." });
      }
    });
  }
  try {
    return Response.json(await run());
  } catch (e) {
    if (e instanceof ResearchNotFound) return Response.json({ error: "not_found", message: e.message }, { status: 404 });
    console.warn("[goose-research] failed");
    return Response.json({ error: "failed", message: "Research didn't work this time." }, { status: 500 });
  }
}

function ndjson(body: (send: (line: unknown) => void) => Promise<void>) {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      async start(controller) {
        await body((line) => controller.enqueue(enc.encode(JSON.stringify(line) + "\n")));
        controller.close();
      },
    }),
    { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } },
  );
}
