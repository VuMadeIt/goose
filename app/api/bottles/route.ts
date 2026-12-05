import { handleList } from "@/server/bottles/http";
import { getBottleRuntime, notConfigured } from "@/server/bottles/runtime";

/** GET /api/bottles: the signed-in sender's bottles. */
export async function GET(req: Request) {
  const rt = await getBottleRuntime();
  return rt ? handleList(req, rt) : notConfigured();
}
