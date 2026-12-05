import { describe, expect, it } from "vitest";
import { GooseEvent, type Actor } from "@/shared/contracts";
import { FIXTURE_BLOCKS, FIXTURE_FRIENDSHIPS, FIXTURE_PROFILES } from "@/shared/fixtures/graph";
import { createAuthContext } from "@/server/auth/context";

let t = new Date("2026-12-05T12:00:00Z");
const ctx = () => {
  t = new Date("2026-12-05T12:00:00Z");
  return createAuthContext({ now: () => t, devVerifier: true, seed: { profiles: FIXTURE_PROFILES, friendships: FIXTURE_FRIENDSHIPS, blocks: FIXTURE_BLOCKS } });
};
const as = (profileId: string): Actor => ({ kind: "profile", profileId });

describe("profiles", () => {
  it("signup creates an editable profile with no friendships", async () => {
    const c = ctx();
    const p = await c.profileService.create("auth-1", { displayName: "  Ada  ", interests: ["Indie games", "indie games", "zines"], instagramHandle: "@Ada.Builds" });
    expect(p).toMatchObject({ displayName: "Ada", interests: ["indie games", "zines"], instagramHandle: "ada.builds", deliveryOptIn: false, isFixture: false });
    expect((await c.friendshipService.list(as(p.id))).friends).toHaveLength(0);
    await expect(c.profileService.create("auth-1", { displayName: "Again" })).rejects.toThrow(/already/);
  });

  it("a patch only changes the keys it names", async () => {
    const c = ctx();
    const p = await c.profileService.create(null, { displayName: "Bo", deliveryOptIn: true });
    const next = await c.profileService.updateMine(as(p.id), { bio: "hello" });
    expect(next).toMatchObject({ bio: "hello", deliveryOptIn: true, displayName: "Bo" });
    await expect(c.profileService.updateMine(as(p.id), { isFixture: true } as never)).rejects.toThrow();
  });

  it("guests cannot read or edit profiles", async () => {
    const c = ctx();
    await expect(c.profileService.getMine({ kind: "guest", guestId: "g" })).rejects.toThrow(/guests/);
  });
});

describe("friendships", () => {
  it("needs both people: request then accept by the other side", async () => {
    const c = ctx();
    const f = await c.friendshipService.request(as("demo_sender"), "demo_target_3");
    expect(f.status).toBe("pending");
    expect(await c.friendshipService.areFriends("demo_sender", "demo_target_3")).toBe(false);
    await expect(c.friendshipService.accept(as("demo_sender"), f.id)).rejects.toThrow(/other person/);
    await expect(c.friendshipService.accept(as("demo_friend_a"), f.id)).rejects.toThrow(/not found/);
    await c.friendshipService.accept(as("demo_target_3"), f.id);
    expect(await c.friendshipService.areFriends("demo_sender", "demo_target_3")).toBe(true);
    expect(c.bus.all().map((e) => e.type)).toEqual(["friendship.requested", "friendship.accepted"]);
    for (const e of c.bus.all()) expect(e.scope.sort()).toEqual(["demo_sender", "demo_target_3"]);
    for (const e of c.bus.all()) GooseEvent.parse(e);
  });

  it("uses a canonical pair, so a reverse request finds the same row", async () => {
    const c = ctx();
    const f = await c.friendshipService.request(as("demo_target_3"), "demo_sender");
    const again = await c.friendshipService.request(as("demo_sender"), "demo_target_3");
    expect(again.id).toBe(f.id);
    expect(f.userA < f.userB).toBe(true);
  });

  it("blocked people look like they don't exist", async () => {
    const c = ctx();
    await expect(c.friendshipService.request(as("demo_sender"), "demo_blocked")).rejects.toThrow(/not found/);
    await expect(c.friendshipService.request(as("demo_blocked"), "demo_sender")).rejects.toThrow(/not found/);
  });

  it("decline closes the request; the decliner's friend list stays clean", async () => {
    const c = ctx();
    const f = await c.friendshipService.request(as("demo_sender"), "demo_unrelated");
    await c.friendshipService.decline(as("demo_unrelated"), f.id);
    const l = await c.friendshipService.list(as("demo_unrelated"));
    expect(l.incoming).toHaveLength(0);
    await expect(c.friendshipService.accept(as("demo_unrelated"), f.id)).rejects.toThrow(/no longer open/);
  });

  it("guests can't befriend anyone", async () => {
    const c = ctx();
    await expect(c.friendshipService.request({ kind: "guest", guestId: "g" }, "demo_sender")).rejects.toThrow(/account/);
  });
});

describe("connection invites", () => {
  it("single-use code creates an accepted friendship", async () => {
    const c = ctx();
    const { code } = await c.friendshipService.createInvite(as("demo_loner"));
    const { friendship, inviterName } = await c.friendshipService.redeemInvite(as("demo_target_1"), code);
    expect(friendship.status).toBe("accepted");
    expect(inviterName).toBe("Demo Loner");
    await expect(c.friendshipService.redeemInvite(as("demo_target_2"), code)).rejects.toThrow(/already used/);
    // Redeeming twice by the same person is harmless.
    await expect(c.friendshipService.redeemInvite(as("demo_target_1"), code)).resolves.toBeTruthy();
    expect(c.bus.all().filter((e) => e.type === "friendship.accepted")).toHaveLength(1);
  });

  it("rejects own, expired, unknown and blocked codes", async () => {
    const c = ctx();
    const { code } = await c.friendshipService.createInvite(as("demo_sender"));
    await expect(c.friendshipService.redeemInvite(as("demo_sender"), code)).rejects.toThrow(/own/);
    await expect(c.friendshipService.redeemInvite(as("demo_blocked"), code)).rejects.toThrow(/doesn't exist/);
    await expect(c.friendshipService.redeemInvite(as("demo_loner"), "nope")).rejects.toThrow(/doesn't exist/);
    t = new Date(t.getTime() + 8 * 24 * 3600_000);
    await expect(c.friendshipService.redeemInvite(as("demo_loner"), code)).rejects.toThrow(/expired/);
  });

  it("stores only a hash of the code", async () => {
    const c = ctx();
    const { code } = await c.friendshipService.createInvite(as("demo_sender"));
    expect(await c.repos.invites.findByCodeHash(code)).toBeNull();
  });
});
