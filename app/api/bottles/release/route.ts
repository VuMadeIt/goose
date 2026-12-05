import { handleRelease } from "@/server/bottles/http";
import { getBottleRuntime, notConfigured } from "@/server/bottles/runtime";

/** POST /api/bottles/release: atomic, idempotent release with server-time expiry. */
export async function POST(req: Request) {
  const rt = await getBottleRuntime();
  return rt ? handleRelease(req, rt) : notConfigured();
}
