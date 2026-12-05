/**
 * Profile, friendship, connection-invite, block and report repositories (J1).
 * In-memory implementations back dev and tests until the Supabase adapters
 * land (the tables already exist in the init migration). Each method maps to
 * a single statement or transaction so the Supabase adapter keeps the same
 * atomicity (e.g. `markRedeemed` is a conditional UPDATE).
 */
import type { Friendship, Profile } from "@/shared/contracts";
import { fail } from "@/server/auth/errors";

export type ConnectionInvite = {
  id: string;
  inviterId: string;
  codeHash: string;
  expiresAt: string;
  redeemedBy: string | null;
  redeemedAt: string | null;
};

export type Report = { id: string; reporterId: string; targetType: "conversation" | "profile" | "guest"; targetId: string; reason: string; createdAt: string };

export interface ProfileRepo {
  get(id: string): Promise<Profile | null>;
  getMany(ids: string[]): Promise<Profile[]>;
  findByAuthUserId(authUserId: string): Promise<Profile | null>;
  insert(p: Profile): Promise<Profile>;
  update(id: string, patch: Partial<Omit<Profile, "id" | "createdAt" | "isFixture" | "authUserId">>): Promise<Profile>;
}

export interface FriendshipRepo {
  get(id: string): Promise<Friendship | null>;
  findPair(a: string, b: string): Promise<Friendship | null>;
  insert(f: Friendship): Promise<Friendship>;
  update(id: string, patch: Partial<Pick<Friendship, "status" | "requestedBy" | "acceptedAt">>): Promise<Friendship>;
  listFor(profileId: string): Promise<Friendship[]>;
}

export interface ConnectionInviteRepo {
  insert(i: ConnectionInvite): Promise<ConnectionInvite>;
  findByCodeHash(hash: string): Promise<ConnectionInvite | null>;
  /** Conditional update: succeeds only if not yet redeemed. Returns false if someone got there first. */
  markRedeemed(id: string, by: string, at: string): Promise<boolean>;
}

export interface BlockRepo {
  block(blockerId: string, blockedId: string): Promise<void>;
  unblock(blockerId: string, blockedId: string): Promise<void>;
  isBlockedEitherWay(a: string, b: string): Promise<boolean>;
}

export interface ReportRepo {
  insert(r: Report): Promise<Report>;
}

/** Canonical pair ordering, matching the `friendships_canonical` check (user_a < user_b). */
export const canonicalPair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

export class InMemoryProfileRepo implements ProfileRepo {
  private rows = new Map<string, Profile>();
  constructor(seed: Profile[] = []) {
    for (const p of seed) this.rows.set(p.id, p);
  }
  async get(id: string) {
    return this.rows.get(id) ?? null;
  }
  async getMany(ids: string[]) {
    return ids.map((id) => this.rows.get(id)).filter((p): p is Profile => !!p);
  }
  async findByAuthUserId(authUserId: string) {
    return [...this.rows.values()].find((p) => p.authUserId === authUserId) ?? null;
  }
  async insert(p: Profile) {
    if (this.rows.has(p.id)) fail("conflict", "profile exists");
    if (p.authUserId && (await this.findByAuthUserId(p.authUserId))) fail("conflict", "profile exists for this account");
    this.rows.set(p.id, p);
    return p;
  }
  async update(id: string, patch: Partial<Profile>) {
    const p = this.rows.get(id);
    if (!p) return fail("not_found", "profile not found");
    const next = { ...p, ...patch, id: p.id, createdAt: p.createdAt, isFixture: p.isFixture, authUserId: p.authUserId };
    this.rows.set(id, next);
    return next;
  }
}

export class InMemoryFriendshipRepo implements FriendshipRepo {
  private rows = new Map<string, Friendship>();
  constructor(seed: Friendship[] = []) {
    for (const f of seed) this.rows.set(f.id, f);
  }
  async get(id: string) {
    return this.rows.get(id) ?? null;
  }
  async findPair(a: string, b: string) {
    const [x, y] = canonicalPair(a, b);
    return [...this.rows.values()].find((f) => f.userA === x && f.userB === y) ?? null;
  }
  async insert(f: Friendship) {
    if (f.userA >= f.userB) fail("invalid", "friendship pair must be canonical");
    if (await this.findPair(f.userA, f.userB)) fail("conflict", "friendship exists");
    this.rows.set(f.id, f);
    return f;
  }
  async update(id: string, patch: Partial<Pick<Friendship, "status" | "requestedBy" | "acceptedAt">>) {
    const f = this.rows.get(id);
    if (!f) return fail("not_found", "friendship not found");
    const next = { ...f, ...patch };
    this.rows.set(id, next);
    return next;
  }
  async listFor(profileId: string) {
    return [...this.rows.values()].filter((f) => f.userA === profileId || f.userB === profileId);
  }
}

export class InMemoryConnectionInviteRepo implements ConnectionInviteRepo {
  private rows = new Map<string, ConnectionInvite>();
  async insert(i: ConnectionInvite) {
    this.rows.set(i.id, i);
    return i;
  }
  async findByCodeHash(hash: string) {
    return [...this.rows.values()].find((i) => i.codeHash === hash) ?? null;
  }
  async markRedeemed(id: string, by: string, at: string) {
    const i = this.rows.get(id);
    if (!i || i.redeemedBy) return false;
    this.rows.set(id, { ...i, redeemedBy: by, redeemedAt: at });
    return true;
  }
}

export class InMemoryBlockRepo implements BlockRepo {
  private rows = new Set<string>();
  constructor(seed: Array<{ blockerId: string; blockedId: string }> = []) {
    for (const b of seed) this.rows.add(`${b.blockerId}|${b.blockedId}`);
  }
  async block(blockerId: string, blockedId: string) {
    if (blockerId === blockedId) fail("invalid", "cannot block yourself");
    this.rows.add(`${blockerId}|${blockedId}`);
  }
  async unblock(blockerId: string, blockedId: string) {
    this.rows.delete(`${blockerId}|${blockedId}`);
  }
  async isBlockedEitherWay(a: string, b: string) {
    return this.rows.has(`${a}|${b}`) || this.rows.has(`${b}|${a}`);
  }
}

export class InMemoryReportRepo implements ReportRepo {
  readonly rows: Report[] = [];
  async insert(r: Report) {
    this.rows.push(r);
    return r;
  }
}
