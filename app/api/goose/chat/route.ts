import { handleGooseChat, RateLimiter } from "@/server/goose-chat/http";
import { gooseChat } from "@/server/goose-chat/service";

const limiter = new RateLimiter();

/** Sessions land with J1 (server/auth). Until then nobody is signed in. */
const resolveActor = async () => null;

/** POST /api/goose/chat: one clarifying question or a draft + audience intent. */
export async function POST(req: Request) {
  return handleGooseChat(req, {
    resolveActor,
    chat: (body) => gooseChat(body),
    allowAnonymous: process.env.NODE_ENV !== "production",
    limiter,
  });
}
