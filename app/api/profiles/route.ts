import { currentSession, fail, getAuthContext, handle, readJson, setDevActorCookie } from "@/server/auth";
import { isProduction } from "@/server/auth/session";
import { ProfileInput } from "@/server/profiles/schemas";

/**
 * Signup: create my profile. Production needs a signed-in Supabase user without a profile.
 * Dev without Supabase: creates a local profile and signs in as it.
 * A verified guest who signs up keeps their conversations (guest is linked to the profile).
 */
export const POST = handle(async (req: Request) => {
  const input = await readJson(req, ProfileInput);
  const ctx = await getAuthContext();
  const s = await currentSession();
  if (s.actor?.kind === "profile") fail("conflict", "you already have a profile");
  if (!s.authUserId && isProduction()) fail("unauthenticated", "sign in first");
  const profile = await ctx.profileService.create(s.authUserId, input);
  if (s.guestId) await ctx.guestService.upgrade(s.guestId, profile.id);
  if (!s.authUserId) await setDevActorCookie(profile.id);
  return Response.json({ profile }, { status: 201 });
});
