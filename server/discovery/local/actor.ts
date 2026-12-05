import type { Actor } from "@/shared/contracts";
import { currentSession } from "@/server/auth";
import { devActor } from "./runtime";

/**
 * The request's actor from J1's session (Supabase user, verified guest, or the dev actor cookie).
 * Outside production the `?as=` / `x-goose-dev-user` fixture actor still works for /dev/discovery.
 */
export async function discoveryActor(req: Request): Promise<Actor | null> {
  // J1's context refuses to start in production until its Supabase repos land: treat as signed out.
  const session = await currentSession().catch(() => null);
  return session?.actor ?? devActor(req);
}
