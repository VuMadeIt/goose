import { z } from "zod";
import { getAuthContext, handle, readJson, setGuestCookie } from "@/server/auth";

/** Checks the code and starts a signed guest session (httpOnly cookie). */
export const POST = handle(async (req: Request) => {
  const { email, code } = await readJson(req, z.object({ email: z.string(), code: z.string() }));
  const ctx = await getAuthContext();
  const guest = await ctx.guestService.verify(email, code);
  await setGuestCookie(guest.id, ctx.now());
  return Response.json({ actor: { kind: "guest", guestId: guest.id } });
});
