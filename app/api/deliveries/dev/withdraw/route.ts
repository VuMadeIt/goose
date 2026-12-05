import { z } from "zod";
import { fail, handle, readJson } from "@/server/auth";
import { isProduction } from "@/server/auth/session";
import { getDeliveryContext } from "@/server/delivery/context";
import { withdrawDevBottle } from "@/server/delivery/dev-seed";

/** DEV ONLY (404 in production): withdraw a fixture bottle, standing in for W2. */
export const POST = handle(async (req: Request) => {
  if (isProduction()) fail("not_found", "not found");
  const { bottleId } = await readJson(req, z.object({ bottleId: z.string().min(1) }));
  await withdrawDevBottle(await getDeliveryContext(), bottleId);
  return Response.json({ ok: true });
});
