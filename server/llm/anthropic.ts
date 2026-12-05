/**
 * One place that builds the Claude client from env. Works with an Anthropic key
 * (ANTHROPIC_API_KEY) or an Anthropic-compatible gateway such as OpenRouter
 * (ANTHROPIC_BASE_URL + ANTHROPIC_AUTH_TOKEN). Returns null when nothing is set,
 * so callers fall back to their deterministic paths.
 */
import Anthropic from "@anthropic-ai/sdk";

type Env = Record<string, string | undefined>;

export function hasClaudeCredentials(env: Env = process.env): boolean {
  return !!(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN);
}

/** True when calls go through a gateway: skip Anthropic-only betas and forced tool_choice. */
export function usesGateway(env: Env = process.env): boolean {
  return !!env.ANTHROPIC_BASE_URL && !/^https:\/\/api\.anthropic\.com\/?$/.test(env.ANTHROPIC_BASE_URL);
}

export function claudeClientFromEnv(opts: { timeout: number; maxRetries?: number }, env: Env = process.env): Anthropic | null {
  if (!hasClaudeCredentials(env)) return null;
  return new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY || null,
    authToken: env.ANTHROPIC_AUTH_TOKEN || null,
    ...(env.ANTHROPIC_BASE_URL ? { baseURL: env.ANTHROPIC_BASE_URL } : {}),
    timeout: opts.timeout,
    maxRetries: opts.maxRetries ?? 1,
  });
}
