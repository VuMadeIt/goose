import { z } from "zod";
import { discoveryActor } from "@/server/discovery/local/actor";
import { runtimeForRun } from "@/server/discovery/local/runtime";
import { researchMatch, ResearchNotFound } from "@/server/goose-chat/match-research";

const Body = z.object({ runId: z.string().min(1), candidateRowId: z.string().min(1), goal: z.string().max(2000).optional() });

/** A few deep looks per sender per hour: it's for people you're about to message, not browsing. */
const WINDOW_MS = 60 * 60 * 1000;
const PER_WINDOW = 15;
const g = globalThis as typeof globalThis & { __gooseResearch?: Map<string, number[]> };

/**
 * POST /api/goose/research → a deeper look at one person on the sender's own shortlist:
 * summary, common ground and an opener, plus which kinds of sources were read (never raw posts).
 */
export async function POST(req: Request) {
  const actor = await discoveryActor(req);
  if (!actor || actor.kind !== "profile") return Response.json({ error: "unauthorized", message: "sign in to continue" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid", message: "runId and candidateRowId are required" }, { status: 400 });

  g.__gooseResearch ??= new Map();
  const now = Date.now();
  const recent = (g.__gooseResearch.get(actor.profileId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= PER_WINDOW) return Response.json({ error: "busy", message: "That's a lot of research for one hour. Try again a bit later." }, { status: 429 });
  g.__gooseResearch.set(actor.profileId, [...recent, now]);

  const rt = await runtimeForRun(actor, parsed.data.runId);
  if (!rt) return Response.json({ error: "not_found", message: "That search isn't yours or has expired." }, { status: 404 });
  try {
    const result = await researchMatch(actor, parsed.data, {
      findCandidate: async (a, runId, id) => (await rt.service.find(a, runId))?.result.candidates.find((c) => c.candidateRowId === id) ?? null,
      provider: rt.provider,
      fetchLink: rt.fetchLink,
      gooseProfile: async (profileId) => {
        const { getAuthContext } = await import("@/server/auth/context");
        const p = await (await getAuthContext()).repos.profiles.get(profileId);
        return p ? { bio: p.bio, interests: p.interests } : null;
      },
    });
    return Response.json(result);
  } catch (e) {
    if (e instanceof ResearchNotFound) return Response.json({ error: "not_found", message: e.message }, { status: 404 });
    console.warn("[goose-research] failed");
    return Response.json({ error: "failed", message: "Research didn't work this time." }, { status: 500 });
  }
}
