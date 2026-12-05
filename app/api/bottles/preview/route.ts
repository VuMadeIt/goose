import { handlePreview } from "@/server/bottles/http";
import { getBottleRuntime, notConfigured } from "@/server/bottles/runtime";

/** POST /api/bottles/preview: privacy-safe reach counts for a selection. */
export async function POST(req: Request) {
  const rt = await getBottleRuntime();
  return rt ? handlePreview(req, rt) : notConfigured();
}
