/**
 * Goose chat and intent extraction (owner: Wajeeh, W2). Server-only: holds the model key.
 *
 * Only the sender's own chat lines reach the model. The result is a suggestion the
 * sender edits and approves on the release card; nothing here sends anything.
 * Import only from route handlers (app/api/goose); never from client components.
 */
import Anthropic from "@anthropic-ai/sdk";
import { claudeClientFromEnv, usesGateway } from "@/server/llm/anthropic";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { fallbackTurn } from "./fallback";
import { GooseChatModelOutput, GooseChatRequest, GooseChatTurn, type ChatLine } from "./schema";

export const DEFAULT_GOOSE_MODEL = "claude-haiku-5-5";
/** Models that accept server-side refusal fallbacks (`fallbacks: "default"`). */
const FALLBACK_CAPABLE = new Set(["claude-opus-5-5", "claude-opus-5", "claude-fable-5-1", "claude-sonnet-5-5"]);

const SYSTEM = `You are Goose, a calm, slightly mischievous goose in a cozy lake app. A person tells you who they would like to reach. You help them write one short message that the goose will carry to relevant people at most one friend away.

Rules:
- Ask at most one clarifying question in the whole conversation, and only if it changes who should receive the message. If clarificationAsked is true, never ask again: produce the draft.
- If the interest and what they want to do about it are already clear (e.g. "friends who enjoy bowling"), do not ask: draft right away.
- A question must be concrete and about their request (e.g. "Do you already bowl, or want to learn?"), never generic. When you ask, give two or three short tappable options and leave draftMessage null.
- draftMessage is addressed to the people who will receive it, in the sender's own first-person voice ("Hi! I'm looking for a few people who…"), under 280 characters, warm and specific. Never just repeat what the sender told you ("I want…"). Use only what the sender clearly meant to share with strangers. Never add names, contact details, locations or private context they told only you.
- audienceTags come from interests the sender stated. Never infer sensitive traits (health, religion, sexuality, ethnicity, politics) or psychological states.
- This is about human connection, not networking, sales, dating or cold outreach. If asked for those, steer gently.
- sensitiveContentFlag is true only when the sender's own words mention self-harm, crisis or danger. Then gooseReply gently suggests reaching out to someone they trust or a local crisis line, and draftMessage is null.
- gooseReply is one or two short sentences. A single "honk" is allowed occasionally.`;

export type GooseChatDeps = { client?: Anthropic | null; model?: string };

function defaultClient(): Anthropic | null {
  // Fixtures-first: without a key (or gateway token) the app uses the deterministic fallback.
  return claudeClientFromEnv({ timeout: 20_000 });
}

/** Goose lines become assistant turns; the API needs the conversation to start with the sender. */
export function toMessages(lines: ChatLine[]): Anthropic.Beta.BetaMessageParam[] {
  const start = lines.findIndex((l) => l.role === "user");
  return lines.slice(start).map((l): Anthropic.Beta.BetaMessageParam => ({ role: l.role === "user" ? "user" : "assistant", content: l.text }));
}

const systemFor = (clarificationAsked: boolean) =>
  `${SYSTEM}\n\nState: ${clarificationAsked ? "you have already asked your one clarifying question, so produce the draft now." : "you have not asked a clarifying question yet."}`;

/** Normalizes and enforces the rules the model may have bent. */
export function normalizeTurn(out: GooseChatModelOutput, clarificationAsked: boolean): GooseChatTurn | null {
  const tags = [...new Set(out.audienceTags.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 6);
  let question = out.clarifyingQuestion?.trim() || null;
  let draft = out.draftMessage?.trim().slice(0, 2000) || null;
  if (out.sensitiveContentFlag) draft = null;
  if (clarificationAsked) question = null;
  if (question) draft = null;
  // Neither asked nor drafted: let the caller use the deterministic fallback.
  if (!question && !draft && !out.sensitiveContentFlag) return null;
  const turn = {
    gooseReply: out.gooseReply.trim().slice(0, 400) || "Honk.",
    clarifyingQuestion: question,
    clarifyingOptions: question ? out.clarifyingOptions.map((o) => o.trim().slice(0, 60)).filter(Boolean).slice(0, 3) : [],
    draftMessage: draft,
    audienceDescription: out.audienceDescription.trim().slice(0, 200) || "people in your extended circle",
    audienceTags: tags.map((t) => t.slice(0, 40)),
    intent: out.intent,
    sensitiveContentFlag: out.sensitiveContentFlag,
    wantedCount: out.wantedCount == null ? null : Math.min(5, Math.max(1, Math.round(out.wantedCount))),
    source: "claude" as const,
  };
  const parsed = GooseChatTurn.safeParse(turn);
  return parsed.success ? parsed.data : null;
}

export async function gooseChat(raw: unknown, deps: GooseChatDeps = {}): Promise<GooseChatTurn> {
  const req = GooseChatRequest.parse(raw);
  const client = deps.client === undefined ? defaultClient() : deps.client;
  if (!client) return fallbackTurn(req.messages, req.clarificationAsked);

  const model = deps.model ?? process.env.GOOSE_ORCHESTRATOR_MODEL ?? DEFAULT_GOOSE_MODEL;
  try {
    const response = await client.beta.messages.parse({
      model,
      max_tokens: 4000,
      system: systemFor(req.clarificationAsked),
      messages: toMessages(req.messages),
      output_config: { effort: "low", format: betaZodOutputFormat(GooseChatModelOutput) },
      ...(FALLBACK_CAPABLE.has(model) && !usesGateway() ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) return fallbackTurn(req.messages, req.clarificationAsked);
    return normalizeTurn(response.parsed_output, req.clarificationAsked) ?? fallbackTurn(req.messages, req.clarificationAsked);
  } catch (error) {
    if (error instanceof Anthropic.APIError) console.warn(`[goose-chat] model error ${error.status}; using fallback`);
    else console.warn("[goose-chat] model call failed; using fallback");
    return fallbackTurn(req.messages, req.clarificationAsked);
  }
}
