/**
 * Postgres implementations of the J1 repositories, over the RPCs in
 * supabase/migrations/20261205030000_auth_profile_repo_rpc.sql. Same interfaces and semantics as the in-memory repos
 * (the shared contract tests in pg-repo.test.ts run against both).
 */
import type { Friendship, Profile } from "@/shared/contracts";
import { fail } from "@/server/auth/errors";
import { first, iso, isoReq, isUuid, patchOf, rows, scalar, type Rpc } from "@/server/auth/pg";
import type { BlockRepo, ConnectionInvite, ConnectionInviteRepo, FriendshipRepo, ProfileRepo, Report, ReportRepo } from "./repo";

type ProfileRow = {
  id: string; auth_user_id: string | null; display_name: string; bio: string; interests: string[]; goals: string;
  instagram_handle: string | null; discoverable: boolean; delivery_opt_in: boolean; is_fixture: boolean; created_at: string;
};
const toProfile = (r: ProfileRow): Profile => ({
  id: r.id, authUserId: r.auth_user_id, displayName: r.display_name, bio: r.bio, interests: r.interests ?? [], goals: r.goals,
  instagramHandle: r.instagram_handle, discoverable: r.discoverable, deliveryOptIn: r.delivery_opt_in, isFixture: r.is_fixture,
  createdAt: isoReq(r.created_at),
});

const PROFILE_PATCH = {
  displayName: "display_name", bio: "bio", interests: "interests", goals: "goals", instagramHandle: "instagram_handle",
  discoverable: "discoverable", deliveryOptIn: "delivery_opt_in",
};

export class PgProfileRepo implements ProfileRepo {
  constructor(private rpc: Rpc) {}
  async get(id: string) {
    return (await this.getMany([id]))[0] ?? null;
  }
  async getMany(ids: string[]) {
    // Non-UUID ids (e.g. a dev cookie naming a fixture profile) can't exist here: not found, not an error.
    ids = ids.filter(isUuid);
    if (!ids.length) return [];
    const byId = new Map((await rows<ProfileRow>(this.rpc, "goose_profiles_get", { p_ids: ids })).map((r) => [r.id, toProfile(r)]));
    return ids.map((id) => byId.get(id)).filter((p): p is Profile => !!p);
  }
  async findByAuthUserId(authUserId: string) {
    const r = await first<ProfileRow>(this.rpc, "goose_profile_by_auth", { p_auth: authUserId });
    return r ? toProfile(r) : null;
  }
  async insert(p: Profile) {
    const r = await first<ProfileRow>(this.rpc, "goose_profile_insert", {
      p_row: {
        id: p.id, auth_user_id: p.authUserId, display_name: p.displayName, bio: p.bio, interests: p.interests, goals: p.goals,
        instagram_handle: p.instagramHandle, discoverable: p.discoverable, delivery_opt_in: p.deliveryOptIn, is_fixture: p.isFixture,
        created_at: p.createdAt, updated_at: p.createdAt,
      },
    });
    return r ? toProfile(r) : fail("conflict", "profile exists for this account");
  }
  async update(id: string, patch: Parameters<ProfileRepo["update"]>[1]) {
    const r = await first<ProfileRow>(this.rpc, "goose_profile_update", { p_id: id, p_patch: patchOf(patch, PROFILE_PATCH) });
    return r ? toProfile(r) : fail("not_found", "profile not found");
  }
}

type FriendshipRow = { id: string; user_a: string; user_b: string; status: Friendship["status"]; requested_by: string; accepted_at: string | null };
const toFriendship = (r: FriendshipRow): Friendship => ({
  id: r.id, userA: r.user_a, userB: r.user_b, status: r.status, requestedBy: r.requested_by, acceptedAt: iso(r.accepted_at),
});

export class PgFriendshipRepo implements FriendshipRepo {
  constructor(private rpc: Rpc, private now: () => Date = () => new Date()) {}
  async get(id: string) {
    const r = await first<FriendshipRow>(this.rpc, "goose_friendship_get", { p_id: id });
    return r ? toFriendship(r) : null;
  }
  async findPair(a: string, b: string) {
    const r = await first<FriendshipRow>(this.rpc, "goose_friendship_pair", { p_a: a, p_b: b });
    return r ? toFriendship(r) : null;
  }
  async insert(f: Friendship) {
    if (f.userA >= f.userB) fail("invalid", "friendship pair must be canonical");
    const r = await first<FriendshipRow>(this.rpc, "goose_friendship_insert", {
      p_row: {
        id: f.id, user_a: f.userA, user_b: f.userB, status: f.status, requested_by: f.requestedBy, accepted_at: f.acceptedAt,
        created_at: this.now().toISOString(),
      },
    });
    return r ? toFriendship(r) : fail("conflict", "friendship exists");
  }
  async update(id: string, patch: Partial<Pick<Friendship, "status" | "requestedBy" | "acceptedAt">>) {
    const r = await first<FriendshipRow>(this.rpc, "goose_friendship_update", {
      p_id: id, p_patch: patchOf(patch, { status: "status", requestedBy: "requested_by", acceptedAt: "accepted_at" }),
    });
    return r ? toFriendship(r) : fail("not_found", "friendship not found");
  }
  async listFor(profileId: string) {
    return (await rows<FriendshipRow>(this.rpc, "goose_friendships_of", { p_profile: profileId })).map(toFriendship);
  }
}

type InviteRow = { id: string; inviter_id: string; code_hash: string; expires_at: string; redeemed_by: string | null; redeemed_at: string | null };
const toInvite = (r: InviteRow): ConnectionInvite => ({
  id: r.id, inviterId: r.inviter_id, codeHash: r.code_hash, expiresAt: isoReq(r.expires_at), redeemedBy: r.redeemed_by, redeemedAt: iso(r.redeemed_at),
});

export class PgConnectionInviteRepo implements ConnectionInviteRepo {
  constructor(private rpc: Rpc) {}
  async insert(i: ConnectionInvite) {
    const r = await first<InviteRow>(this.rpc, "goose_connection_invite_insert", {
      p_row: { id: i.id, inviter_id: i.inviterId, code_hash: i.codeHash, expires_at: i.expiresAt, redeemed_by: i.redeemedBy, redeemed_at: i.redeemedAt },
    });
    return toInvite(r!);
  }
  async findByCodeHash(hash: string) {
    const r = await first<InviteRow>(this.rpc, "goose_connection_invite_by_hash", { p_hash: hash });
    return r ? toInvite(r) : null;
  }
  async markRedeemed(id: string, by: string, at: string) {
    return scalar<boolean>(this.rpc, "goose_connection_invite_redeem", { p_id: id, p_by: by, p_at: at });
  }
}

export class PgBlockRepo implements BlockRepo {
  constructor(private rpc: Rpc) {}
  async block(blockerId: string, blockedId: string) {
    if (blockerId === blockedId) fail("invalid", "cannot block yourself");
    await rows(this.rpc, "goose_block", { p_blocker: blockerId, p_blocked: blockedId });
  }
  async unblock(blockerId: string, blockedId: string) {
    await rows(this.rpc, "goose_unblock", { p_blocker: blockerId, p_blocked: blockedId });
  }
  async isBlockedEitherWay(a: string, b: string) {
    return scalar<boolean>(this.rpc, "goose_blocked_either_way", { p_a: a, p_b: b });
  }
}

export class PgReportRepo implements ReportRepo {
  constructor(private rpc: Rpc) {}
  async insert(r: Report) {
    await rows(this.rpc, "goose_report_insert", {
      p_row: { id: r.id, reporter_id: r.reporterId, target_type: r.targetType, target_id: r.targetId, reason: r.reason, created_at: r.createdAt },
    });
    return r;
  }
}
