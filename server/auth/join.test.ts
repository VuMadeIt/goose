import { describe, expect, it } from "vitest";
import { FIXTURE_BLOCKS, FIXTURE_FRIENDSHIPS, FIXTURE_PROFILES } from "@/shared/fixtures/graph";
import { createAuthContext } from "./context";
import { instagramHandleFrom, interestsFrom } from "./join";

describe("join by invite", () => {
  it("reads an Instagram handle from @handle or a profile link", () => {
    expect(instagramHandleFrom("@Kofi.Makes.Beats")).toBe("Kofi.Makes.Beats");
    expect(instagramHandleFrom("https://www.instagram.com/barsoapang/?hl=en")).toBe("barsoapang");
    expect(instagramHandleFrom("instagram.com/imsunnywu")).toBe("imsunnywu");
    expect(instagramHandleFrom("  ")).toBe("");
  });

  it("splits interests on commas, semicolons and new lines, up to 10", () => {
    expect(interestsFrom("beats, running; startups\nfilm ,,")).toEqual(["beats", "running", "startups", "film"]);
    expect(interestsFrom(Array.from({ length: 14 }, (_, i) => `x${i}`).join(","))).toHaveLength(10);
  });

  it("peeks at an invite without using it, and not once it's used or expired", async () => {
    let t = new Date("2026-12-05T12:00:00Z");
    const c = createAuthContext({ now: () => t, devVerifier: true, seed: { profiles: FIXTURE_PROFILES, friendships: FIXTURE_FRIENDSHIPS, blocks: FIXTURE_BLOCKS } });
    const { code } = await c.friendshipService.createInvite({ kind: "profile", profileId: "demo_loner" });
    expect(await c.friendshipService.peekInvite(code)).toEqual({ inviterName: "Ines M" });
    expect(await c.friendshipService.peekInvite("nope")).toBeNull();
    await c.friendshipService.redeemInvite({ kind: "profile", profileId: "demo_target_1" }, code);
    expect(await c.friendshipService.peekInvite(code)).toBeNull();
    const { code: later } = await c.friendshipService.createInvite({ kind: "profile", profileId: "demo_loner" });
    t = new Date(t.getTime() + 8 * 24 * 3600_000);
    expect(await c.friendshipService.peekInvite(later)).toBeNull();
  });
});
