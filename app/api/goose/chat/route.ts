import { handleGooseChat, RateLimiter } from "@/server/goose-chat/http";
import { gooseChat } from "@/server/goose-chat/service";

const limiter = new RateLimiter();

/** J1 session cookies. If auth storage isn't available (e.g. production before Supabase), nobody is signed in. */
const resolveActor = async () => {
  try {
    const { currentSession } = await import("@/server/auth/http");
    return (await currentSession()).actor;
  } catch {
    return null;
  }
};

/** POST /api/goose/chat: one clarifying question or a draft + audience intent. */
export async function POST(req: Request) {
  return handleGooseChat(req, {
    resolveActor,
    chat: (body) => gooseChat(body),
    allowAnonymous: process.env.NODE_ENV !== "production",
    limiter,
  });
}
