/** Reads the Supabase Auth user from request cookies (server only). */
import { createServerClient } from "@supabase/ssr";
import type { CookieReader } from "./session";

export function supabaseConfigured() {
  return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export async function supabaseUserIdFromCookies(cookies: CookieReader): Promise<string | null> {
  const client = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookies.getAll(),
      // Session refresh writes happen in the client/proxy; route handlers only read here.
      setAll: () => {},
    },
  });
  const { data, error } = await client.auth.getUser();
  return error ? null : (data.user?.id ?? null);
}
