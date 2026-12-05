/**
 * Framework-light handlers behind app/api/bottles/*. Each takes its dependencies so it can
 * be tested with fixtures; the route files only wire the runtime.
 */
import { z } from "zod";
import { ApprovedDraft, Id, Timestamp, type Actor, type BottleService, type DiscoveryService } from "@/shared/contracts";
import { BottleError, HTTP_STATUS } from "./errors";
import { ExpiryChoice, ExpiryError, resolveExpiry } from "./expiry";
import { summarizeReach } from "./preview";

export type ActorResolver = (req: Request) => Promise<Actor | null>;
export type BottleHttpDeps = {
  resolveActor: ActorResolver;
  bottles: BottleService;
  discovery: Pick<DiscoveryService, "getResults">;
  now?: () => Date;
};

/**
 * Release body. The client sends an expiry *choice*; the server turns it into an absolute
 * time at the moment of release, so the countdown starts on release using server time.
 * An absolute `expiresAt` is accepted too (still validated against server time).
 */
export const ReleaseRequest = z
  .object({
    draft: ApprovedDraft,
    selectedCandidateRowIds: z.array(Id).max(5),
    expiry: ExpiryChoice.optional(),
    expiresAt: Timestamp.optional(),
    idempotencyKey: z.string().min(8).max(100),
  })
  .refine((r) => (r.expiry ? 1 : 0) + (r.expiresAt ? 1 : 0) === 1, "send exactly one of expiry or expiresAt");

export const PreviewRequest = z.object({ discoveryRunId: Id, selectedCandidateRowIds: z.array(Id).max(5) });

export function errorResponse(e: unknown): Response {
  if (e instanceof BottleError) return Response.json({ error: e.code, message: e.message }, { status: HTTP_STATUS[e.code] });
  if (e instanceof z.ZodError) return Response.json({ error: "invalid", message: e.issues[0]?.message ?? "invalid request" }, { status: 400 });
  console.error("[bottles] unexpected error", e);
  return Response.json({ error: "internal", message: "Something went wrong." }, { status: 500 });
}

async function actorOrThrow(deps: BottleHttpDeps, req: Request): Promise<Actor> {
  const actor = await deps.resolveActor(req);
  if (!actor) throw new BottleError("unauthorized", "sign in to continue");
  return actor;
}

async function jsonBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new BottleError("invalid", "body must be JSON");
  }
}

export async function handleRelease(req: Request, deps: BottleHttpDeps): Promise<Response> {
  try {
    const actor = await actorOrThrow(deps, req);
    const body = ReleaseRequest.parse(await jsonBody(req));
    let expiresAt = body.expiresAt!;
    if (body.expiry) {
      try {
        expiresAt = resolveExpiry(body.expiry, (deps.now ?? (() => new Date()))());
      } catch (e) {
        throw new BottleError("invalid", e instanceof ExpiryError ? e.message : "invalid expiry");
      }
    }
    const result = await deps.bottles.release(actor, {
      draft: body.draft, selectedCandidateRowIds: body.selectedCandidateRowIds, expiresAt, idempotencyKey: body.idempotencyKey,
    });
    return Response.json(result, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function handlePreview(req: Request, deps: BottleHttpDeps): Promise<Response> {
  try {
    const actor = await actorOrThrow(deps, req);
    const body = PreviewRequest.parse(await jsonBody(req));
    const result = await deps.discovery.getResults(actor, body.discoveryRunId).catch(() => {
      throw new BottleError("not_found", "discovery run not found");
    });
    const known = new Set(result.candidates.map((c) => c.candidateRowId));
    if (body.selectedCandidateRowIds.some((id) => !known.has(id))) throw new BottleError("invalid", "selected candidate not in discovery run");
    return Response.json({ reach: summarizeReach(result.candidates, body.selectedCandidateRowIds), limitations: result.limitations, source: result.source });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function handleList(req: Request, deps: BottleHttpDeps): Promise<Response> {
  try {
    const actor = await actorOrThrow(deps, req);
    return Response.json({ bottles: await deps.bottles.listMine(actor) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function handleGet(req: Request, bottleId: string, deps: BottleHttpDeps): Promise<Response> {
  try {
    const actor = await actorOrThrow(deps, req);
    return Response.json({ bottle: await deps.bottles.get(actor, bottleId) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function handleWithdraw(req: Request, bottleId: string, deps: BottleHttpDeps): Promise<Response> {
  try {
    const actor = await actorOrThrow(deps, req);
    await deps.bottles.withdraw(actor, bottleId);
    return Response.json({ bottle: await deps.bottles.get(actor, bottleId) });
  } catch (e) {
    return errorResponse(e);
  }
}
