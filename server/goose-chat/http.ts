/** Handler behind POST /api/goose/chat. */
import { z } from "zod";
import type { Actor } from "@/shared/contracts";
import type { GooseChatTurn } from "./schema";

export type GooseChatHttpDeps = {
  resolveActor: (req: Request) => Promise<Actor | null>;
  chat: (body: unknown) => Promise<GooseChatTurn>;
  /** Anonymous chat is allowed only outside production (dev routes, no auth yet). */
  allowAnonymous: boolean;
  limiter?: RateLimiter;
};

/** Tiny fixed-window limiter per caller. Per-instance only; good enough to stop accidental loops. */
export class RateLimiter {
  private hits = new Map<string, { windowStart: number; count: number }>();
  constructor(private max = 20, private windowMs = 60_000, private now = () => Date.now()) {}
  allow(key: string): boolean {
    const t = this.now();
    const h = this.hits.get(key);
    if (!h || t - h.windowStart >= this.windowMs) {
      this.hits.set(key, { windowStart: t, count: 1 });
      return true;
    }
    h.count++;
    return h.count <= this.max;
  }
}

export async function handleGooseChat(req: Request, deps: GooseChatHttpDeps): Promise<Response> {
  const actor = await deps.resolveActor(req);
  if (!actor && !deps.allowAnonymous) return Response.json({ error: "unauthorized", message: "sign in to talk to Goose" }, { status: 401 });
  const key = actor ? (actor.kind === "profile" ? actor.profileId : actor.guestId) : (req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon");
  if (deps.limiter && !deps.limiter.allow(key)) return Response.json({ error: "rate_limited", message: "Goose needs a breather. Try again in a minute." }, { status: 429 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid", message: "body must be JSON" }, { status: 400 });
  }
  try {
    return Response.json(await deps.chat(body));
  } catch (e) {
    if (e instanceof z.ZodError) return Response.json({ error: "invalid", message: e.issues[0]?.message ?? "invalid request" }, { status: 400 });
    console.error("[goose-chat] unexpected error", e);
    return Response.json({ error: "internal", message: "Goose got distracted. Try again." }, { status: 500 });
  }
}
