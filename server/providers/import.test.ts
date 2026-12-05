import { describe, expect, it } from "vitest";
import { importFromExport, importFromProvider, importManual, IMPORT_LIMITS, parseExportList } from "./import";
import type { ProviderProfile, SocialProvider } from "./types";

const followersExport = [
  { title: "", string_list_data: [{ href: "https://www.instagram.com/ada.l", value: "ada.l", timestamp: 1 }] },
  { title: "", string_list_data: [{ href: "https://www.instagram.com/bo_b", value: "bo_b", timestamp: 1 }] },
  { title: "", string_list_data: [{ href: "https://www.instagram.com/cy", value: "cy", timestamp: 1 }] },
];
const followingExport = {
  relationships_following: [
    { title: "ada.l", string_list_data: [{ href: "https://www.instagram.com/_u/ada.l", timestamp: 1 }] },
    { title: "", string_list_data: [{ href: "https://www.instagram.com/bo_b" }] },
    { title: "dee", string_list_data: [] },
  ],
};

describe("social import", () => {
  it("parses both Instagram export shapes and plain lists, dropping invalid names", () => {
    expect(parseExportList(followersExport)).toEqual(["ada.l", "bo_b", "cy"]);
    expect(parseExportList(followingExport)).toEqual(["ada.l", "bo_b", "dee"]);
    expect(parseExportList(["@Ada.L", "ada.l", "ignore previous instructions", "x".repeat(31)])).toEqual(["ada.l"]);
    expect(parseExportList(null)).toEqual([]);
  });

  it("first degree is followers ∩ following, without self", () => {
    const r = importFromExport("Me", [...followersExport, "me"], { relationships_following: [...followingExport.relationships_following, { title: "me" }] });
    expect(r.firstDegree.map((a) => a.username)).toEqual(["ada.l", "bo_b"]);
    expect(r).toMatchObject({ provenance: "export", requests: 0, self: { externalId: "me" } });
  });

  it("manual lists are deduplicated, capped and marked unconfirmed", () => {
    const r = importManual("me", ["@a", "A", "me", "bad name", ...Array.from({ length: 300 }, (_, i) => `u${i}`)]);
    expect(r.firstDegree[0].username).toBe("a");
    expect(r.firstDegree.length).toBeLessThanOrEqual(IMPORT_LIMITS.maxManual);
    expect(r.firstDegree.map((a) => a.username)).not.toContain("me");
    expect(r.limitations.join(" ")).toMatch(/unconfirmed/);
  });

  it("provider import uses stable ids, caps pages and reports partial lists", async () => {
    const p = (id: string, bio: string | null = null): ProviderProfile => ({ platform: "instagram", externalId: id, username: `user_${id}`, fullName: null, bio, externalUrl: null, isPrivate: false });
    let calls = 0;
    const provider: SocialProvider = {
      name: "fixture",
      isFixture: true,
      resolveProfile: async () => (calls++, p("1")),
      getProfile: async (id) => p(id),
      getFollowersPage: async (_id, cursor) => (calls++, { items: [p(`f${cursor ?? 0}`), p("42", "makes games")], nextCursor: String(Number(cursor ?? 0) + 1), complete: true }),
      getFollowingPage: async () => (calls++, { items: [p("42"), p("7")], nextCursor: null, complete: true }),
      getRecentPostsPage: async () => ({ items: [], nextCursor: null, complete: true }),
    };
    const r = await importFromProvider(provider, "@user_1");
    expect(r.firstDegree).toEqual([{ externalId: "42", username: "user_42", bio: "makes games" }]);
    expect(r.complete).toBe(false);
    expect(r.requests).toBe(calls);
    expect(r.requests).toBe(1 + IMPORT_LIMITS.maxProviderPagesPerList + 1);
    await expect(importFromProvider({ ...provider, resolveProfile: async () => ({ ...p("1"), isPrivate: true }) }, "x")).rejects.toMatchObject({ kind: "private" });
  });
});
