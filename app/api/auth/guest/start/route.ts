import { z } from "zod";
import { getAuthContext, handle, readJson } from "@/server/auth";
import { isProduction } from "@/server/auth/session";

/** Sends a 6-digit code to the email. In dev (no Supabase) the code comes back in the response. */
export const POST = handle(async (req: Request) => {
  const { email } = await readJson(req, z.object({ email: z.string() }));
  const ctx = await getAuthContext();
  const { devCode } = await ctx.guestService.start(email);
  return Response.json({ sent: true, ...(devCode && !isProduction() ? { devCode } : {}) });
});
