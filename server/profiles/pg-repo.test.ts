/**
 * Contract tests for the J1 repositories: the same cases run against the in-memory repos and
 * the Postgres repos (PGlite with all migrations + supabase/migrations/20261205030000_auth_profile_repo_rpc.sql).
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { Profile } from "@/shared/contracts";
import { InMemoryGuestSessionRepo, type GuestRecord, type GuestSessionRepo } from "@/server/auth/guest";
import { PgGuestSessionRepo } from "@/server/auth/pg-guest-repo";
import { createTestDb, type TestDb } from "@/server/auth/pg-test-db";
import { PgBlockRepo, PgConnectionInviteRepo, PgFriendshipRepo, PgProfileRepo, PgReportRepo } from "./pg-repo";
import {
  canonicalPair, InMemoryBlockRepo, InMemoryConnectionInviteRepo, InMemoryFriendshipRepo, InMemoryProfileRepo, InMemoryReportRepo,
  type BlockRepo, type ConnectionInviteRepo, type FriendshipRepo, type ProfileRepo, type ReportRepo,
} from "./repo";

type Repos = { profiles: ProfileRepo; friendships: FriendshipRepo; invites: ConnectionInviteRepo; blocks: BlockRepo; reports: ReportRepo; guests: GuestSessionRepo };

let pg: TestDb;
beforeAll(async () => {
  pg = await createTestDb();
}, 60_000);

const impls: Array<[string, () => Repos]> = [
  ["in-memory", () => ({
    profiles: new InMemoryProfileRepo(), friendships: new InMemoryFriendshipRepo(), invites: new InMemoryConnectionInviteRepo(),
    blocks: new InMemoryBlockRepo(), reports: new InMemoryReportRepo(), guests: new InMemoryGuestSessionRepo(),
  })],
  ["postgres", () => ({
    profiles: new PgProfileRepo(pg.rpc), friendships: new PgFriendshipRepo(pg.rpc), invites: new PgConnectionInviteRepo(pg.rpc),
    blocks: new PgBlockRepo(pg.rpc), reports: new PgReportRepo(pg.rpc), guests: new PgGuestSessionRepo(pg.rpc),
  })],
];

const id = () => crypto.randomUUID();
const at = (s: number) => new Date(Date.UTC(2026, 11, 5, 12, 0, s)).toISOString();
const profile = (over: Partial<Profile> = {}): Profile => ({
  id: id(), authUserId: null, displayName: "Ada", bio: "", interests: ["games"], goals: "", instagramHandle: null,
  discoverable: true, deliveryOptIn: false, isFixture: false, createdAt: at(0), ...over,
});

describe.each(impls)("J1 repositories (%s)", (_name, make) => {
  it("profiles: insert, get, getMany keeps order, patch writes only named keys", async () => {
    const r = make();
    const a = await r.profiles.insert(profile({ displayName: "Ada", interests: ["games", "music"] }));
    const b = await r.profiles.insert(profile({ displayName: "Bo" }));
    expect(await r.profiles.get(a.id)).toEqual(a);
    expect((await r.profiles.getMany([b.id, id(), a.id])).map((p) => p.displayName)).toEqual(["Bo", "Ada"]);
    const u = await r.profiles.update(a.id, { bio: "hi", instagramHandle: null, deliveryOptIn: true });
    expect(u).toMatchObject({ bio: "hi", deliveryOptIn: true, interests: ["games", "music"], displayName: "Ada", createdAt: a.createdAt });
    await expect(r.profiles.update(id(), { bio: "x" })).rejects.toMatchObject({ code: "not_found" });
    await expect(r.profiles.insert({ ...a })).rejects.toMatchObject({ code: "conflict" });
    expect(await r.profiles.get(id())).toBeNull();
  });

  it("profiles: one profile per auth user", async () => {
    const r = make();
    const authUserId = id();
    await pg.db.query(`insert into auth.users (id) values ($1)`, [authUserId]);
    const p = await r.profiles.insert(profile({ authUserId }));
    expect((await r.profiles.findByAuthUserId(authUserId))?.id).toBe(p.id);
    await expect(r.profiles.insert(profile({ authUserId }))).rejects.toMatchObject({ code: "conflict" });
    expect(await r.profiles.findByAuthUserId(id())).toBeNull();
  });

  it("friendships: canonical pair, unique, patch, listFor", async () => {
    const r = make();
    const [a, b, c] = [await r.profiles.insert(profile()), await r.profiles.insert(profile()), await r.profiles.insert(profile())];
    const [x, y] = canonicalPair(a.id, b.id);
    const f = await r.friendships.insert({ id: id(), userA: x, userB: y, status: "pending", requestedBy: a.id, acceptedAt: null });
    expect(await r.friendships.findPair(b.id, a.id)).toEqual(f);
    await expect(r.friendships.insert({ id: id(), userA: y, userB: x, status: "pending", requestedBy: a.id, acceptedAt: null })).rejects.toMatchObject({ code: "invalid" });
    await expect(r.friendships.insert({ ...f, id: id() })).rejects.toMatchObject({ code: "conflict" });
    const ok = await r.friendships.update(f.id, { status: "accepted", acceptedAt: at(5) });
    expect(ok).toMatchObject({ status: "accepted", acceptedAt: at(5), requestedBy: a.id });
    expect((await r.friendships.listFor(a.id)).map((g) => g.id)).toEqual([f.id]);
    expect(await r.friendships.listFor(c.id)).toEqual([]);
    expect(await r.friendships.get(f.id)).toEqual(ok);
    await expect(r.friendships.update(id(), { status: "declined" })).rejects.toMatchObject({ code: "not_found" });
  });

  it("connection invites: redeem succeeds exactly once", async () => {
    const r = make();
    const [a, b, c] = [await r.profiles.insert(profile()), await r.profiles.insert(profile()), await r.profiles.insert(profile())];
    const inv = await r.invites.insert({ id: id(), inviterId: a.id, codeHash: `h-${id()}`, expiresAt: at(50), redeemedBy: null, redeemedAt: null });
    expect(await r.invites.findByCodeHash(inv.codeHash)).toEqual(inv);
    const results = await Promise.all([r.invites.markRedeemed(inv.id, b.id, at(1)), r.invites.markRedeemed(inv.id, c.id, at(2))]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect((await r.invites.findByCodeHash(inv.codeHash))?.redeemedBy).toBe(results[0] ? b.id : c.id);
    expect(await r.invites.findByCodeHash("nope")).toBeNull();
  });

  it("blocks are checked both ways and idempotent", async () => {
    const r = make();
    const [a, b] = [await r.profiles.insert(profile()), await r.profiles.insert(profile())];
    expect(await r.blocks.isBlockedEitherWay(a.id, b.id)).toBe(false);
    await r.blocks.block(a.id, b.id);
    await r.blocks.block(a.id, b.id);
    expect(await r.blocks.isBlockedEitherWay(b.id, a.id)).toBe(true);
    await expect(r.blocks.block(a.id, a.id)).rejects.toMatchObject({ code: "invalid" });
    await r.blocks.unblock(a.id, b.id);
    expect(await r.blocks.isBlockedEitherWay(a.id, b.id)).toBe(false);
    await r.reports.insert({ id: id(), reporterId: a.id, targetType: "profile", targetId: b.id, reason: "spam", createdAt: at(3) });
  });

  it("guest sessions: one per contact, patch, upgrade lookup", async () => {
    const r = make();
    const p = await r.profiles.insert(profile());
    const g: GuestRecord = { id: id(), contactHash: `c-${id()}`, verificationMethod: "email_otp", verifiedAt: null, upgradedProfileId: null, createdAt: at(0) };
    expect(await r.guests.insert(g)).toEqual(g);
    expect(await r.guests.findByContactHash(g.contactHash)).toEqual(g);
    const v = await r.guests.update(g.id, { verifiedAt: at(4) });
    expect(v.verifiedAt).toBe(at(4));
    await r.guests.update(g.id, { upgradedProfileId: p.id });
    expect((await r.guests.findUpgradedTo(p.id)).map((x) => x.id)).toEqual([g.id]);
    expect(await r.guests.get(g.id)).toMatchObject({ verifiedAt: at(4), upgradedProfileId: p.id });
    await expect(r.guests.update(id(), { verifiedAt: at(1) })).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("J1 RPC draft", () => {
  it("only service_role may execute the repository functions", async () => {
    const { rows } = await pg.db.query<{ svc: boolean; auth: boolean; anon: boolean }>(
      `select has_function_privilege('service_role', 'public.goose_profile_update(uuid, jsonb)', 'execute') as svc,
              has_function_privilege('authenticated', 'public.goose_profile_update(uuid, jsonb)', 'execute') as auth,
              has_function_privilege('anon', 'public.goose_guest_by_contact(text)', 'execute') as anon`,
    );
    expect(rows[0]).toEqual({ svc: true, auth: false, anon: false });
  });

  it("the Postgres guest repo returns the winner on a concurrent first verification", async () => {
    const guests = new PgGuestSessionRepo(pg.rpc);
    const contactHash = `race-${id()}`;
    const mk = (): GuestRecord => ({ id: id(), contactHash, verificationMethod: "email_otp", verifiedAt: at(1), upgradedProfileId: null, createdAt: at(1) });
    const [a, b] = await Promise.all([guests.insert(mk()), guests.insert(mk())]);
    expect(a.id).toBe(b.id);
  });

  it("malformed ids are not found, never a server error", async () => {
    expect(await new PgProfileRepo(pg.rpc).get("demo_sender")).toBeNull();
    await expect(new PgFriendshipRepo(pg.rpc).get("not-a-uuid")).rejects.toMatchObject({ code: "not_found" });
  });

  it("profile patches reject columns that aren't updatable", async () => {
    const profiles = new PgProfileRepo(pg.rpc);
    const p = await profiles.insert(profile());
    await expect(profiles.update(p.id, { isFixture: true } as never)).rejects.toThrow(/not updatable/);
  });
});
