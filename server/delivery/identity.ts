/** Who the actor is across guest upgrades: a profile also owns the guest sessions it upgraded. */
import type { Actor, Participant } from "@/shared/contracts";
import type { GuestSessionRepo } from "@/server/auth/guest";

export const actorKey = (a: Actor) => (a.kind === "profile" ? a.profileId : a.guestId);
export const participantOf = (a: Actor): Participant => (a.kind === "profile" ? { kind: "profile", id: a.profileId } : { kind: "guest", id: a.guestId });

export async function identitiesOf(actor: Actor, guests: GuestSessionRepo): Promise<string[]> {
  if (actor.kind === "guest") return [actor.guestId];
  return [actor.profileId, ...(await guests.findUpgradedTo(actor.profileId)).map((g) => g.id)];
}

/** Event scope for a participant: the participant id, plus the profile a guest upgraded to. */
export async function scopeOf(p: Participant, guests: GuestSessionRepo): Promise<string[]> {
  if (p.kind === "profile") return [p.id];
  const g = await guests.get(p.id);
  return g?.upgradedProfileId ? [p.id, g.upgradedProfileId] : [p.id];
}
