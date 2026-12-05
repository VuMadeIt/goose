/** Route-handler helpers: session lookup, body validation and error mapping. */
import { cookies } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import type { Actor } from "@/shared/contracts";
import { getAuthContext } from "./context";
import { flushRelays, relaysPending } from "./event-bus";
import { asServiceError, fail } from "./errors";
import { COOKIE, isProduction, resolveSession, signGuestCookie, type Session } from "./session";
import { supabaseConfigured, supabaseUserIdFromCookies } from "./supabase";

export async function currentSession(): Promise<Session> {
  const ctx = await getAuthContext();
  const jar = await cookies();
  return resolveSession(jar, {
    profiles: ctx.repos.profiles,
    guests: ctx.repos.guests,
    supabaseUserId: supabaseConfigured() ? supabaseUserIdFromCookies : undefined,
    now: ctx.now,
  });
}

export async function requireActor(): Promise<Actor> {
  const { actor } = await currentSession();
  return actor ?? fail("unauthenticated", "sign in or verify your email first");
}

export async function requireProfile(): Promise<Extract<Actor, { kind: "profile" }>> {
  const actor = await requireActor();
  return actor.kind === "profile" ? actor : fail("forbidden", "this needs a Goose account");
}

export async function readJson<S extends z.ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("invalid", "expected a JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail("invalid", parsed.error.issues[0]?.message ?? "invalid input");
  return parsed.data;
}

export function errorResponse(e: unknown): Response {
  const se = asServiceError(e);
  if (se) return Response.json({ error: { code: se.code, message: se.message, ...(se.reason ? { reason: se.reason } : {}) } }, { status: se.status });
  if (e instanceof z.ZodError) return Response.json({ error: { code: "invalid", message: e.issues[0]?.message ?? "invalid input" } }, { status: 400 });
  console.error("[goose] unexpected error", e);
  return Response.json({ error: { code: "internal", message: "something went wrong" } }, { status: 500 });
}

/** Wraps a handler so thrown ServiceErrors become JSON error responses. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      return errorResponse(e);
    } finally {
      // Events published during this request are relayed to other instances in the background;
      // `after` keeps a serverless function alive until that finishes.
      if (relaysPending()) {
        try {
          after(flushRelays);
        } catch {
          void flushRelays(); // outside a request scope (tests, scripts)
        }
      }
    }
  };
}

const cookieBase = () => ({ httpOnly: true, sameSite: "lax" as const, secure: isProduction(), path: "/" });

export async function setGuestCookie(guestId: string, now: Date) {
  const { value, expires } = signGuestCookie(guestId, now);
  (await cookies()).set(COOKIE.guest, value, { ...cookieBase(), expires });
}

export async function setDevActorCookie(profileId: string | null) {
  if (isProduction()) fail("not_found", "not found");
  const jar = await cookies();
  if (profileId) jar.set(COOKIE.dev, profileId, cookieBase());
  else jar.delete(COOKIE.dev);
}

export async function setQuickCookie(value: string, expires: Date) {
  (await cookies()).set(COOKIE.quick, value, { ...cookieBase(), expires });
}

export async function clearSessionCookies() {
  const jar = await cookies();
  jar.delete(COOKIE.guest);
  jar.delete(COOKIE.dev);
  jar.delete(COOKIE.quick);
}
