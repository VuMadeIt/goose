import { z } from "zod";
import { fail, handle, readJson } from "@/server/auth";
import { isProduction } from "@/server/auth/session";
import { getDeliveryContext } from "@/server/delivery/context";
import { seedDevRelease } from "@/server/delivery/dev-seed";

/** DEV ONLY (404 in production): release a labeled fixture bottle from demo_sender through the real DeliveryService. */
export const POST = handle(async (req: Request) => {
  if (isProduction()) fail("not_found", "not found");
  const opts = await readJson(req, z.object({ scenario: z.enum(["partial", "sufficient"]).default("partial"), expiresInMinutes: z.number().int().min(1).max(2880).default(1440), body: z.string().min(1).max(2000).optional() }));
  const r = await seedDevRelease(await getDeliveryContext(), opts);
  return Response.json({ bottleId: r.bottle.id, expiresAt: r.bottle.expiresAt, deliveries: r.deliveries.map((d) => ({ id: d.id, channel: d.channel, status: d.status })), candidates: r.candidates });
});
