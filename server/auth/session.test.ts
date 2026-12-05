import { afterEach, describe, expect, it, vi } from "vitest";
import { DevGuestVerifier, GuestService, InMemoryGuestSessionRepo } from "./guest";
import { COOKIE, resolveSession, signGuestCookie, verifyGuestCookie, type CookieReader } from "./session";
import { InMemoryProfileRepo } from "@/server/profiles/repo";
import { FIXTURE_PROFILES } from "@/shared/fixtures/graph";

const T0 = new Date("2026-12-05T12:00:00Z");
const jar = (c: Record<string, string>): CookieReader => ({
  get: (n) => (n in c ? { value: c[n] } : undefined),
  getAll: () => Object.entries(c).map(([name, value]) => ({ name, value })),
});

async function setup() {
  const guests = new InMemoryGuestSessionRepo();
  const profiles = new InMemoryProfileRepo(FIXTURE_PROFILES);
  const verifier = new DevGuestVerifier(() => T0);
  const service = new GuestService({ repo: guests, verifier, contactSecret: "s".repeat(32), now: () => T0 });
  return { guests, profiles, service };
}

afterEach(() => vi.unstubAllEnvs());

describe("guest cookie", () => {
  it("round-trips and rejects tampering and expiry", () => {
    const { value } = signGuestCookie("g1", T0, "x".repeat(32));
    expect(verifyGuestCookie(value, T0, "x".repeat(32))).toBe("g1");
    expect(verifyGuestCookie(value.replace("g1", "g2"), T0, "x".repeat(32))).toBeNull();
    expect(verifyGuestCookie(value, T0, "y".repeat(32))).toBeNull();
    expect(verifyGuestCookie(value, new Date(T0.getTime() + 31 * 24 * 3600_000), "x".repeat(32))).toBeNull();
    expect(verifyGuestCookie("garbage", T0)).toBeNull();
  });
});

describe("guest verification", () => {
  it("issues a guest only for the right code, and the same email gets the same guest", async () => {
    const { service } = await setup();
    const { devCode } = await service.start("Someone@Example.com ");
    await expect(service.verify("someone@example.com", devCode === "000000" ? "111111" : "000000")).rejects.toThrow(/didn't match/);
    const g = await service.verify("someone@example.com", devCode!);
    expect(g.verifiedAt).toBe(T0.toISOString());
    expect(g).not.toHaveProperty("email");
    const again = await service.verify("someone@example.com", (await service.start("someone@example.com")).devCode!);
    expect(again.id).toBe(g.id);
  });

  it("codes are single use and attempts are limited", async () => {
    const { service } = await setup();
    const { devCode } = await service.start("a@b.co");
    await service.verify("a@b.co", devCode!);
    await expect(service.verify("a@b.co", devCode!)).rejects.toThrow();
    await service.start("c@d.co");
    for (let i = 0; i < 5; i++) await service.verify("c@d.co", "999999").catch(() => {});
    await expect(service.verify("c@d.co", "999999")).rejects.toThrow(/too many/);
  });

  it("upgrade links a guest to one profile only", async () => {
    const { service } = await setup();
    const g = await service.verify("u@x.co", (await service.start("u@x.co")).devCode!);
    await service.upgrade(g.id, "p1");
    await expect(service.upgrade(g.id, "p2")).rejects.toThrow(/another profile/);
  });
});

describe("resolveSession", () => {
  it("resolves a verified guest from a signed cookie", async () => {
    const { service, guests, profiles } = await setup();
    const g = await service.verify("r@x.co", (await service.start("r@x.co")).devCode!);
    const s = await resolveSession(jar({ [COOKIE.guest]: signGuestCookie(g.id, T0).value }), { guests, profiles, now: () => T0 });
    expect(s.actor).toEqual({ kind: "guest", guestId: g.id });
  });

  it("returns no actor without cookies or with an unknown guest", async () => {
    const { guests, profiles } = await setup();
    expect((await resolveSession(jar({}), { guests, profiles })).actor).toBeNull();
    const s = await resolveSession(jar({ [COOKIE.guest]: signGuestCookie("nobody", T0).value }), { guests, profiles, now: () => T0 });
    expect(s.actor).toBeNull();
  });

  it("honors the dev actor cookie outside production only", async () => {
    const { guests, profiles } = await setup();
    const c = jar({ [COOKIE.dev]: "demo_sender" });
    expect((await resolveSession(c, { guests, profiles })).actor).toEqual({ kind: "profile", profileId: "demo_sender" });
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GOOSE_SESSION_SECRET", "z".repeat(32));
    expect((await resolveSession(c, { guests, profiles })).actor).toBeNull();
  });

  it("maps a Supabase auth user to their profile, ahead of a guest cookie", async () => {
    const { guests, profiles, service } = await setup();
    await profiles.insert({ ...FIXTURE_PROFILES[0], id: "p_auth", authUserId: "auth-1", isFixture: false });
    const g = await service.verify("q@x.co", (await service.start("q@x.co")).devCode!);
    const s = await resolveSession(jar({ [COOKIE.guest]: signGuestCookie(g.id, T0).value }), { guests, profiles, now: () => T0, supabaseUserId: async () => "auth-1" });
    expect(s.actor).toEqual({ kind: "profile", profileId: "p_auth" });
    expect(s.guestId).toBe(g.id);
  });

  it("refuses to run in production without a session secret", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GOOSE_SESSION_SECRET", "");
    expect(() => signGuestCookie("g", T0)).toThrow(/GOOSE_SESSION_SECRET/);
  });
});
