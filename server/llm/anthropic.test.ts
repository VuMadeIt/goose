import { describe, expect, it } from "vitest";
import { claudeClientFromEnv, usesGateway } from "./anthropic";

describe("claudeClientFromEnv", () => {
  it("is null with no credentials (fixtures-first)", () => {
    expect(claudeClientFromEnv({ timeout: 1000 }, {})).toBeNull();
  });
  it("accepts an Anthropic key or a gateway token", () => {
    expect(claudeClientFromEnv({ timeout: 1000 }, { ANTHROPIC_API_KEY: "k" })).not.toBeNull();
    const c = claudeClientFromEnv({ timeout: 1000 }, { ANTHROPIC_AUTH_TOKEN: "t", ANTHROPIC_BASE_URL: "https://openrouter.ai/api" });
    expect(c?.baseURL).toBe("https://openrouter.ai/api");
  });
  it("detects a gateway", () => {
    expect(usesGateway({ ANTHROPIC_BASE_URL: "https://openrouter.ai/api" })).toBe(true);
    expect(usesGateway({ ANTHROPIC_BASE_URL: "https://api.anthropic.com" })).toBe(false);
    expect(usesGateway({})).toBe(false);
  });
});
