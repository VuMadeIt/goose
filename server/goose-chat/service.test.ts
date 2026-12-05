import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_CLARIFYING_QUESTION, extractTags, fallbackTurn, inferIntent, INTEREST_QUESTION, wantedCountFrom } from "./fallback";
import { GooseChatTurn, type GooseChatModelOutput } from "./schema";
import { gooseChat, normalizeTurn, toMessages } from "./service";

const GOAL = "Everyone around me is chasing internships. I want to meet someone who just enjoys building weird things.";

function stubClient(result: { parsed_output?: GooseChatModelOutput | null; stop_reason?: string } | Error) {
  const parse = vi.fn(async () => {
    if (result instanceof Error) throw result;
    return { stop_reason: "end_turn", parsed_output: null, ...result };
  });
  return { client: { beta: { messages: { parse } } } as unknown as Anthropic, parse };
}

const modelOut = (over: Partial<GooseChatModelOutput> = {}): GooseChatModelOutput => ({
  gooseReply: "Honk. Got it.", clarifyingQuestion: null, clarifyingOptions: [], draftMessage: "Anyone just like building weird things?",
  audienceDescription: "people who build odd things for fun", audienceTags: ["Building Weird Things", "software projects"],
  intent: "understand", sensitiveContentFlag: false, wantedCount: null, ...over,
});

describe("fallback goose chat", () => {
  it("drafts straight away when the interest and intent are clear", () => {
    const t = fallbackTurn([{ role: "user", text: "I want a group of friends who enjoy bowling" }], false);
    expect(t.clarifyingQuestion).toBeNull();
    expect(t.audienceTags).toEqual(["bowling"]);
    expect(t.intent).toBe("meet");
    expect(t.draftMessage).toMatch(/^Hi! I'm looking for a few people who enjoy bowling/);
    expect(GooseChatTurn.parse(t)).toBeTruthy();
  });

  it("asks what they want to do when only the interest is known, then drafts", () => {
    const first = fallbackTurn([{ role: "user", text: "someone into chess" }], false);
    expect(first.clarifyingQuestion).toBe(DEFAULT_CLARIFYING_QUESTION);
    expect(first.clarifyingOptions).toHaveLength(3);
    expect(first.draftMessage).toBeNull();
    const second = fallbackTurn([{ role: "user", text: "someone into chess" }, { role: "goose", text: DEFAULT_CLARIFYING_QUESTION }, { role: "user", text: "Learn from someone" }], true);
    expect(second.intent).toBe("learn_from");
    expect(second.audienceTags).toEqual(["chess"]);
    expect(second.draftMessage).toContain("chess");
  });

  it("asks for an interest when there is none and uses the answer as tags", () => {
    const first = fallbackTurn([{ role: "user", text: "I want to meet people" }], false);
    expect(first.clarifyingQuestion).toBe(INTEREST_QUESTION);
    expect(first.clarifyingOptions).toEqual([]);
    const second = fallbackTurn([{ role: "user", text: "I want to meet people" }, { role: "goose", text: INTEREST_QUESTION }, { role: "user", text: "film photography" }], true);
    expect(second.audienceTags).toEqual(["film photography"]);
    expect(second.draftMessage).toContain("film photography");
  });

  it("keeps known tags from longer goals", () => {
    const t = fallbackTurn([{ role: "user", text: GOAL }], false);
    expect(t.audienceTags).toContain("building weird things");
    expect(t.draftMessage).toContain("building weird things");
  });

  it("never asks twice even if the sender keeps talking", () => {
    const t = fallbackTurn([{ role: "user", text: GOAL }, { role: "user", text: "also games" }], true);
    expect(t.clarifyingQuestion).toBeNull();
    expect(t.draftMessage).toBeTruthy();
  });

  it("never drafts from a crisis message, even after the sender keeps talking", () => {
    const t = fallbackTurn([{ role: "user", text: "I want to hurt myself" }, { role: "goose", text: "..." }, { role: "user", text: "I just want someone who plays indie games" }], false);
    expect(t.sensitiveContentFlag).toBe(false);
    expect(t.draftMessage).toBeNull(); // first line of a fresh segment: asks its question first
    expect(t.clarifyingQuestion).toBeTruthy();
  });

  it("flags crisis language and does not draft a message", () => {
    const t = fallbackTurn([{ role: "user", text: "I want to hurt myself" }], false);
    expect(t.sensitiveContentFlag).toBe(true);
    expect(t.draftMessage).toBeNull();
    expect(t.clarifyingQuestion).toBeNull();
  });

  it("reads how many people the sender wants", () => {
    expect(wantedCountFrom("I want a group of friends who enjoy bowling")).toBe(4);
    expect(wantedCountFrom("find me 2 people into chess")).toBe(2);
    expect(wantedCountFrom("someone to climb with")).toBe(1);
    expect(wantedCountFrom("anyone into indie games?")).toBeNull();
    expect(fallbackTurn([{ role: "user", text: "I want a group of friends who enjoy bowling" }], false).wantedCount).toBe(4);
  });

  it("extracts tags and intent from plain language", () => {
    expect(extractTags("I make indie games and side projects")).toEqual(["indie games", "software projects"]);
    expect(extractTags("friends who enjoy bowling")).toEqual(["bowling"]);
    expect(extractTags("someone interested in film photography near me")).toEqual(["film photography"]);
    expect(inferIntent("someone to build with")).toBe("build_with");
    expect(inferIntent("a mentor I can learn from")).toBe("learn_from");
    expect(inferIntent("hello")).toBeNull();
  });
});

describe("gooseChat", () => {
  it("uses the fallback when no client is configured", async () => {
    const t = await gooseChat({ messages: [{ role: "user", text: GOAL }] }, { client: null });
    expect(t.source).toBe("fallback");
  });

  it("rejects malformed requests", async () => {
    await expect(gooseChat({ messages: [] }, { client: null })).rejects.toThrow();
    await expect(gooseChat({ messages: [{ role: "goose", text: "hi" }] }, { client: null })).rejects.toThrow();
  });

  it("returns a normalized Claude turn and sends only the chat lines", async () => {
    const { client, parse } = stubClient({ parsed_output: modelOut() });
    const t = await gooseChat({ messages: [{ role: "user", text: GOAL }] }, { client, model: "claude-opus-5-5" });
    expect(t).toMatchObject({ source: "claude", audienceTags: ["building weird things", "software projects"] });
    const params = (parse.mock.calls[0] as unknown[])[0] as { messages: Array<{ role: string; content: string }>; fallbacks?: string };
    expect(params.messages[0]).toEqual({ role: "user", content: GOAL });
    expect(params.fallbacks).toBe("default");
  });

  it("falls back on API errors, refusals and empty parses", async () => {
    for (const r of [new Anthropic.APIError(500, undefined, "boom", new Headers()), { stop_reason: "refusal" }, { parsed_output: null }]) {
      const { client } = stubClient(r as never);
      const t = await gooseChat({ messages: [{ role: "user", text: GOAL }] }, { client });
      expect(t.source).toBe("fallback");
    }
  });
});

describe("normalizeTurn", () => {
  it("drops a second clarifying question and hands an empty turn to the fallback", () => {
    expect(normalizeTurn(modelOut({ clarifyingQuestion: "Again?", clarifyingOptions: ["a"], draftMessage: null }), true)).toBeNull();
    const kept = normalizeTurn(modelOut({ clarifyingQuestion: "Again?" }), true)!;
    expect(kept.clarifyingQuestion).toBeNull();
    expect(kept.draftMessage).toBeTruthy();
  });
  it("clears the draft when asking or when content is sensitive", () => {
    expect(normalizeTurn(modelOut({ clarifyingQuestion: "Build or understand?" }), false)!.draftMessage).toBeNull();
    expect(normalizeTurn(modelOut({ sensitiveContentFlag: true }), false)!.draftMessage).toBeNull();
  });
});

describe("toMessages", () => {
  it("always starts with a sender turn and maps goose lines to assistant", () => {
    const m = toMessages([{ role: "goose", text: "hi" }, { role: "user", text: "a" }, { role: "goose", text: "b" }, { role: "user", text: "c" }]);
    expect(m.map((x) => x.role)).toEqual(["user", "assistant", "user"]);
  });
});
