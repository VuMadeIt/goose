import { fail, getAuthContext, handle, readJson, setDevActorCookie, setQuickCookie } from "@/server/auth";
import { instagramHandleFrom, interestsFrom, JoinInput } from "@/server/auth/join";
import { quickLoginKey, signQuickCookie } from "@/server/auth/quick-login";
import { isProduction } from "@/server/auth/session";

/** Join is on where quick login is, or in dev (see server/auth/join.ts). */
const joinOn = () => !!quickLoginKey() || !isProduction();

/** GET /api/auth/join?code=… → who invited you, if the code is still good. */
export const GET = handle(async (req: Request) => {
  if (!joinOn()) fail("not_found", "not found");
  const code = new URL(req.url).searchParams.get("code") ?? "";
  const peek = code ? await (await getAuthContext()).friendshipService.peekInvite(code) : null;
  if (!peek) fail("not_found", "This invite has already been used or has expired. Ask your friend for a new one.");
  return Response.json(peek);
});

/** POST /api/auth/join → creates the profile, signs this browser in as it, and makes you friends with the inviter. */
export const POST = handle(async (req: Request) => {
  if (!joinOn()) fail("not_found", "not found");
  const input = await readJson(req, JoinInput);
  const ctx = await getAuthContext();
  if (!(await ctx.friendshipService.peekInvite(input.code))) fail("not_found", "This invite has already been used or has expired. Ask your friend for a new one.");
  const profile = await ctx.profileService.create(null, {
    displayName: input.displayName,
    bio: input.bio,
    interests: interestsFrom(input.interests),
    instagramHandle: instagramHandleFrom(input.instagram) || null,
    discoverable: true,
    // They joined to be found and reached by friends of friends; they can turn this off in their profile.
    deliveryOptIn: true,
  });
  const { inviterName } = await ctx.friendshipService.redeemInvite({ kind: "profile", profileId: profile.id }, input.code);
  const key = quickLoginKey();
  if (key) {
    const { value, expires } = signQuickCookie(profile.id, ctx.now(), key);
    await setQuickCookie(value, expires);
  } else await setDevActorCookie(profile.id);
  return Response.json({ profileId: profile.id, inviterName }, { status: 201 });
});
