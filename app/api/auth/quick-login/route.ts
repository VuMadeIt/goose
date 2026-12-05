import { getAuthContext, handle, setQuickCookie } from "@/server/auth";
import { fail } from "@/server/auth/errors";
import { cleanQuickName, keyMatches, newQuickProfile, quickLoginKey, quickProfileId, signQuickCookie } from "@/server/auth/quick-login";

/**
 * Temporary demo access: /api/auth/quick-login?key=<GOOSE_QUICK_LOGIN_KEY>&name=<display name>.
 * 404 unless the env var is set; a wrong key looks the same as quick login being off.
 * Signs in as the profile for that name (created on first use) and redirects to the app.
 */
export const GET = handle(async (req: Request) => {
  const key = quickLoginKey();
  const params = new URL(req.url).searchParams;
  if (!key || !keyMatches(params.get("key"), key)) fail("not_found", "not found");
  const name = cleanQuickName(params.get("name")) ?? "Demo";
  const ctx = await getAuthContext();
  const id = quickProfileId(key!, name);
  const now = ctx.now();
  if (!(await ctx.repos.profiles.get(id))) await ctx.repos.profiles.insert(newQuickProfile(id, name, now)).catch(async (e) => {
    if (!(await ctx.repos.profiles.get(id))) throw e; // lost a race with another tab: fine
  });
  const { value, expires } = signQuickCookie(id, now, key!);
  await setQuickCookie(value, expires);
  // Relative on purpose: behind a proxy (Render) req.url is the internal address, e.g. localhost:10000.
  return new Response(null, { status: 303, headers: { location: "/" } });
});
