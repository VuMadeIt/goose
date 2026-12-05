import { clearSessionCookies, handle } from "@/server/auth";

/** Clears the guest, dev and quick-login cookies. Supabase sign-out happens in the browser client. */
export const POST = handle(async () => {
  await clearSessionCookies();
  return Response.json({ ok: true });
});
