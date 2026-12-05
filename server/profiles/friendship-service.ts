/**
 * Friendships and personal connection invites (J1).
 *
 * Rules (spec §1, §5.0, AGENTS.md):
 * - Only `accepted` rows are graph edges, and acceptance needs both people.
 * - A reply, signup or co-attendance never creates an edge.
 * - Blocks (either direction) hide the other person: we answer "not found".
 * - A connection invite is single-use and personal. The inviter's consent is
 *   creating and handing over the code; the redeemer's is redeeming it.
 */
import type { Actor, Friendship } from "@/shared/contracts";
import { fail } from "@/server/auth/errors";
import type { Publish } from "@/server/auth/event-bus";
import { hashToken, newToken } from "@/server/auth/tokens";
import { canonicalPair, type BlockRepo, type ConnectionInviteRepo, type FriendshipRepo, type ProfileRepo } from "./repo";

export const CONNECTION_INVITE_TTL_MS = 7 * 24 * 3600_000;

export type FriendshipServiceDeps = {
  friendships: FriendshipRepo;
  profiles: ProfileRepo;
  blocks: BlockRepo;
  invites: ConnectionInviteRepo;
  publish: Publish;
  now?: () => Date;
  newId?: () => string;
};

export type FriendListItem = { friendshipId: string; profileId: string; displayName: string; since: string | null };
export type FriendList = { friends: FriendListItem[]; incoming: FriendListItem[]; outgoing: FriendListItem[] };

const other = (f: Friendship, me: string) => (f.userA === me ? f.userB : f.userA);

function requireProfile(actor: Actor): string {
  if (actor.kind !== "profile") return fail("forbidden", "create a Goose account to add friends");
  return actor.profileId;
}

export class FriendshipService {
  private now: () => Date;
  private newId: () => string;
  constructor(private deps: FriendshipServiceDeps) {
    this.now = deps.now ?? (() => new Date());
    this.newId = deps.newId ?? (() => crypto.randomUUID());
  }

  async request(actor: Actor, targetId: string): Promise<Friendship> {
    const me = requireProfile(actor);
    if (targetId === me) fail("invalid", "you can't befriend yourself");
    const target = await this.deps.profiles.get(targetId);
    if (!target || (await this.deps.blocks.isBlockedEitherWay(me, targetId))) fail("not_found", "person not found");

    const existing = await this.deps.friendships.findPair(me, targetId);
    if (existing?.status === "accepted" || (existing?.status === "pending")) return existing;
    let f: Friendship;
    if (existing) {
      f = await this.deps.friendships.update(existing.id, { status: "pending", requestedBy: me, acceptedAt: null });
    } else {
      const [userA, userB] = canonicalPair(me, targetId);
      f = await this.deps.friendships.insert({ id: this.newId(), userA, userB, status: "pending", requestedBy: me, acceptedAt: null });
    }
    this.deps.publish({ type: "friendship.requested", scope: [me, targetId], payload: { friendshipId: f.id } });
    return f;
  }

  async accept(actor: Actor, friendshipId: string): Promise<Friendship> {
    const me = requireProfile(actor);
    const f = await this.deps.friendships.get(friendshipId);
    if (!f || (f.userA !== me && f.userB !== me)) return fail("not_found", "request not found");
    if (f.status === "accepted") return f;
    if (f.status !== "pending") fail("conflict", "this request is no longer open");
    if (f.requestedBy === me) fail("forbidden", "the other person has to accept");
    if (await this.deps.blocks.isBlockedEitherWay(f.userA, f.userB)) fail("not_found", "request not found");
    const next = await this.deps.friendships.update(f.id, { status: "accepted", acceptedAt: this.now().toISOString() });
    this.deps.publish({ type: "friendship.accepted", scope: [f.userA, f.userB], payload: { friendshipId: f.id } });
    return next;
  }

  async decline(actor: Actor, friendshipId: string): Promise<void> {
    const me = requireProfile(actor);
    const f = await this.deps.friendships.get(friendshipId);
    if (!f || (f.userA !== me && f.userB !== me)) return fail("not_found", "request not found");
    if (f.status !== "pending") fail("conflict", "this request is no longer open");
    if (f.requestedBy === me) fail("forbidden", "you can't decline your own request");
    await this.deps.friendships.update(f.id, { status: "declined" });
  }

  async list(actor: Actor): Promise<FriendList> {
    const me = requireProfile(actor);
    const rows = await this.deps.friendships.listFor(me);
    const names = new Map((await this.deps.profiles.getMany(rows.map((f) => other(f, me)))).map((p) => [p.id, p.displayName]));
    const item = (f: Friendship): FriendListItem => ({ friendshipId: f.id, profileId: other(f, me), displayName: names.get(other(f, me)) ?? "Goose user", since: f.acceptedAt });
    return {
      friends: rows.filter((f) => f.status === "accepted").map(item),
      incoming: rows.filter((f) => f.status === "pending" && f.requestedBy !== me).map(item),
      outgoing: rows.filter((f) => f.status === "pending" && f.requestedBy === me).map(item),
    };
  }

  async areFriends(a: string, b: string): Promise<boolean> {
    return (await this.deps.friendships.findPair(a, b))?.status === "accepted";
  }

  async friendIds(profileId: string): Promise<string[]> {
    return (await this.deps.friendships.listFor(profileId)).filter((f) => f.status === "accepted").map((f) => other(f, profileId));
  }

  /** Creates a single-use personal invite code. The raw code is returned once and never stored. */
  async createInvite(actor: Actor): Promise<{ code: string; expiresAt: string }> {
    const me = requireProfile(actor);
    const code = newToken(18);
    const expiresAt = new Date(this.now().getTime() + CONNECTION_INVITE_TTL_MS).toISOString();
    await this.deps.invites.insert({ id: this.newId(), inviterId: me, codeHash: hashToken(code), expiresAt, redeemedBy: null, redeemedAt: null });
    return { code, expiresAt };
  }

  /** Who an unused, unexpired invite code is from, without using it (the join page shows it). */
  async peekInvite(code: string): Promise<{ inviterName: string } | null> {
    const inv = await this.deps.invites.findByCodeHash(hashToken(code.trim()));
    if (!inv || inv.redeemedBy || this.now() >= new Date(inv.expiresAt)) return null;
    const inviter = await this.deps.profiles.get(inv.inviterId);
    return inviter ? { inviterName: inviter.displayName } : null;
  }

  async redeemInvite(actor: Actor, code: string): Promise<{ friendship: Friendship; inviterName: string }> {
    const me = requireProfile(actor);
    const inv = await this.deps.invites.findByCodeHash(hashToken(code.trim()));
    if (!inv) return fail("not_found", "that invite code doesn't exist");
    if (inv.inviterId === me) fail("invalid", "that's your own invite code");
    if (inv.redeemedBy && inv.redeemedBy !== me) fail("conflict", "that invite code was already used");
    if (!inv.redeemedBy && this.now() >= new Date(inv.expiresAt)) fail("expired", "that invite code has expired");
    if (await this.deps.blocks.isBlockedEitherWay(me, inv.inviterId)) fail("not_found", "that invite code doesn't exist");
    const inviter = await this.deps.profiles.get(inv.inviterId);
    if (!inviter) return fail("not_found", "that invite code doesn't exist");

    if (!inv.redeemedBy && !(await this.deps.invites.markRedeemed(inv.id, me, this.now().toISOString()))) fail("conflict", "that invite code was already used");

    const now = this.now().toISOString();
    const existing = await this.deps.friendships.findPair(me, inv.inviterId);
    let friendship: Friendship;
    if (existing?.status === "accepted") friendship = existing;
    else {
      friendship = existing
        ? await this.deps.friendships.update(existing.id, { status: "accepted", acceptedAt: now })
        : await this.deps.friendships.insert({ id: this.newId(), ...pair(me, inv.inviterId), status: "accepted", requestedBy: inv.inviterId, acceptedAt: now });
      this.deps.publish({ type: "friendship.accepted", scope: [me, inv.inviterId], payload: { friendshipId: friendship.id } });
    }
    return { friendship, inviterName: inviter.displayName };
  }
}

const pair = (a: string, b: string) => {
  const [userA, userB] = canonicalPair(a, b);
  return { userA, userB };
};
