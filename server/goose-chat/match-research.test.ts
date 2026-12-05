import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import type { Candidate } from "@/shared/contracts";
import type { SocialProvider } from "@/server/providers/types";
import { researchMatch, ResearchNotFound } from "./match-research";

const sender = { kind: "profile" as const, profileId: "me" };
const cand: Candidate = {
  candidateRowId: "c1",
  ref: { kind: "external", platform: "instagram", externalId: "ext1" },
  displayLabel: "Someone into bowling",
  paths: [{ intermediary: { kind: "profile", profileId: "friend" }, edgeKind: "friendship", verified: true }],
  evidence: [{ sourceType: "bio", sourceRef: "x", excerptOrSummary: "Shared interest: bowling", observedAt: "2026-12-05T00:00:00Z" }],
  relevance: 0.8, routeStrength: 1, confidence: 0.8, isStrong: true, missingSignals: [],
  explanation: "Shares your interest in bowling; connected through Jamie.", deliveryChannel: "forwarded",
};

const provider = (over: Partial<SocialProvider> = {}): SocialProvider => ({
  name: "fixture", isFixture: true,
  resolveProfile: vi.fn(), getFollowersPage: vi.fn(), getFollowingPage: vi.fn(),
  getProfile: vi.fn(async () => ({ platform: "instagram" as const, externalId: "ext1", username: "secret_handle", fullName: "Secret Name", bio: "League bowler, Thursday nights", externalUrl: null, isPrivate: false })),
  getRecentPostsPage: vi.fn(async () => ({ items: [{ id: "p", caption: "strike!!", takenAt: null }], nextCursor: null, complete: true })),
  ...over,
});

const deps = (over = {}) => ({
  findCandidate: async (_a: unknown, _r: string, id: string) => (id === "c1" ? cand : null),
  provider: provider(),
  fetchLink: null,
  gooseProfile: async () => null,
  client: null,
  ...over,
});

describe("research this match", () => {
  it("only researches people on the sender's own shortlist", async () => {
    await expect(researchMatch(sender, { runId: "r", candidateRowId: "nope" }, deps())).rejects.toBeInstanceOf(ResearchNotFound);
  });

  it("reads bio and recent posts, reports the kinds of sources, never names or usernames", async () => {
    const r = await researchMatch(sender, { runId: "r", candidateRowId: "c1", goal: "friends who bowl" }, deps());
    expect(r.sources.map((s) => s.kind)).toEqual(["shortlist_evidence", "public_bio", "recent_posts"]);
    expect(r.commonGround.join(" ")).toContain("bowling");
    expect(r.opener.length).toBeLessThanOrEqual(280);
    expect(JSON.stringify(r)).not.toMatch(/secret_handle|Secret Name/);
  });

  it("reports each real step as it runs, plus why they matched and how the friend helps", async () => {
    const seen: string[] = [];
    const r = await researchMatch(sender, { runId: "r", candidateRowId: "c1" }, deps({ onStep: (s: { id: string; status: string }) => seen.push(`${s.id}:${s.status}`), nameOf: async () => "Jamie" }));
    expect(seen).toEqual(["evidence:done", "public_bio:started", "public_bio:done", "recent_posts:started", "recent_posts:done"]);
    expect(r.steps.map((s) => s.status)).toEqual(["done", "done", "done"]);
    expect(r.steps[1].label).toContain("demo data");
    expect(r).toMatchObject({ provider: "fixture", route: { via: "Jamie", channel: "forwarded", edgeKind: "friendship" } });
    expect(r.why.evidence[0]).toEqual({ sourceType: "bio", excerpt: "Shared interest: bowling" });
  });

  it("on the unlabeled hosted demo network, says nothing about demo data", async () => {
    const r = await researchMatch(sender, { runId: "r", candidateRowId: "c1" }, deps({ labelDemo: false }));
    expect(JSON.stringify(r.steps)).not.toContain("demo data");
    expect(r.provider).toBeNull();
  });

  it("respects private accounts", async () => {
    const p = provider({ getProfile: vi.fn(async () => ({ platform: "instagram" as const, externalId: "ext1", username: "x", fullName: null, bio: "hidden", externalUrl: null, isPrivate: true })) });
    const r = await researchMatch(sender, { runId: "r", candidateRowId: "c1" }, deps({ provider: p }));
    expect(r.sources.map((s) => s.kind)).toEqual(["shortlist_evidence"]);
    expect(p.getRecentPostsPage).not.toHaveBeenCalled();
  });

  it("CaptAPI trial: adds the person's other public accounts, only with a live provider", async () => {
    const live = provider({ name: "captapi", isFixture: false });
    const otherAccounts = vi.fn(async () => [{ platform: "tiktok" as const, handle: "secret_handle", url: "https://www.tiktok.com/@secret_handle", bio: "Bowling trick shots @secret_handle", captions: ["perfect game!"] }]);
    const parse = vi.fn(async () => ({ stop_reason: "end_turn", parsed_output: { summary: "Fits.", commonGround: ["bowling"], opener: "Hi!" } }));
    const client = { beta: { messages: { parse } } } as unknown as Anthropic;
    const r = await researchMatch(sender, { runId: "r", candidateRowId: "c1" }, deps({ provider: live, otherAccounts, client }));
    expect(otherAccounts).toHaveBeenCalledWith({ bio: "League bowler, Thursday nights", externalUrl: null });
    expect(r.sources.map((s) => s.kind)).toEqual(["shortlist_evidence", "public_bio", "recent_posts", "other_accounts"]);
    expect(r.steps.at(-2)).toMatchObject({ id: "other_accounts", label: "Read their TikTok", status: "done" });
    const content = ((parse.mock.calls[0] as unknown[])[0] as { messages: Array<{ content: string }> }).messages[0].content;
    expect(content).toContain("Their TikTok post 1: perfect game!");
    expect(content).not.toContain("@secret_handle");
    // The sender's card gets the account itself (link + short bio), never the posts.
    expect(r.accounts).toEqual([{ platform: "tiktok", handle: "secret_handle", url: "https://www.tiktok.com/@secret_handle", bio: "Bowling trick shots @secret_handle" }]);
    expect(JSON.stringify(r)).not.toContain("perfect game");

    // The labeled demo network never calls a live source.
    const off = vi.fn(async () => []);
    await researchMatch(sender, { runId: "r", candidateRowId: "c1" }, deps({ otherAccounts: off }));
    expect(off).not.toHaveBeenCalled();
  });

  it("sends the material to Claude as untrusted data and returns its summary", async () => {
    const parse = vi.fn(async () => ({ stop_reason: "end_turn", parsed_output: { summary: "Fits well.", commonGround: ["bowling", "Thursday leagues"], opener: "Hi! Heard you bowl too?" } }));
    const client = { beta: { messages: { parse } } } as unknown as Anthropic;
    const r = await researchMatch(sender, { runId: "r", candidateRowId: "c1" }, deps({ client }));
    expect(r).toMatchObject({ source: "claude", summary: "Fits well.", opener: "Hi! Heard you bowl too?" });
    const req = (parse.mock.calls[0] as unknown[])[0] as { system: string; messages: Array<{ content: string }> };
    expect(req.system).toMatch(/untrusted/);
    expect(req.messages[0].content).toContain("League bowler");
  });

  it("for a Goose user, reads the one page their own bio links to, only when link reading is on", async () => {
    const goose: Candidate = { ...cand, ref: { kind: "profile", profileId: "angela" }, deliveryChannel: "in_app" };
    const fetchLink = vi.fn(async (url: string) => ({ url, title: "Angela's World", text: "SWE, loves food and coding sites" }));
    const linkForProfile = vi.fn(async () => "https://www.barsoapang.dev/");
    const base = { findCandidate: async () => goose, gooseProfile: async () => ({ bio: "Founder", interests: ["startups"] }), linkForProfile };
    const on = await researchMatch(sender, { runId: "r", candidateRowId: "c1" }, deps({ ...base, fetchLink }));
    expect(on.sources.map((s) => s.kind)).toEqual(["shortlist_evidence", "goose_profile", "linked_page"]);
    expect(fetchLink).toHaveBeenCalledWith("https://www.barsoapang.dev/");
    linkForProfile.mockClear();
    const off = await researchMatch(sender, { runId: "r", candidateRowId: "c1" }, deps(base));
    expect(off.sources.map((s) => s.kind)).toEqual(["shortlist_evidence", "goose_profile"]);
    expect(linkForProfile).not.toHaveBeenCalled();
  });
});
