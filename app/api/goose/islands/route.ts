import { getAuthContext, handle, requireProfile } from "@/server/auth";

/**
 * GET /api/goose/islands → the signed-in person's own island and their accepted friends' islands.
 * Only names and the interests each person chose to share for matching. Never friends-of-friends:
 * the client never gets the graph (AGENTS.md). People Goose found appear from the sender's own
 * discovery result, client-side.
 */
export const GET = handle(async () => {
  const actor = await requireProfile();
  const ctx = await getAuthContext();
  const ids = await ctx.friendshipService.friendIds(actor.profileId);
  const [me, friends] = await Promise.all([ctx.repos.profiles.get(actor.profileId), ctx.repos.profiles.getMany(ids)]);
  const view = (p: { id: string; displayName: string; interests: string[] }) => ({ id: p.id, displayName: p.displayName, interests: p.interests.slice(0, 6) });
  return Response.json({
    me: me ? view(me) : { id: actor.profileId, displayName: "You", interests: [] },
    friends: friends.map(view).sort((a, b) => a.displayName.localeCompare(b.displayName)),
  });
});
