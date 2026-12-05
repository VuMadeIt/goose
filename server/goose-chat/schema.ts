/**
 * Goose chat contracts (spec §5: clarifyingQuestion, draftMessage, audienceDescription,
 * audienceTags, intent, sensitiveContentFlag). Lane-local; the API route and composer share them.
 */
import { z } from "zod";
import { AudienceSpec } from "@/shared/contracts";

export const GooseIntent = AudienceSpec.shape.intent;
export type GooseIntent = z.infer<typeof GooseIntent>;

export const ChatLine = z.object({
  role: z.enum(["user", "goose"]),
  text: z.string().trim().min(1).max(2000),
});
export type ChatLine = z.infer<typeof ChatLine>;

export const GooseChatRequest = z.object({
  messages: z
    .array(ChatLine)
    .min(1)
    .max(12)
    .refine((m) => m.at(-1)?.role === "user", "the last message must be from the sender"),
  /** True once Goose has asked its one clarifying question in this conversation. */
  clarificationAsked: z.boolean().default(false),
});
export type GooseChatRequest = z.input<typeof GooseChatRequest>;

/** What the model must return. Kept flat and small so structured output stays reliable. */
export const GooseChatModelOutput = z.object({
  gooseReply: z.string().describe("One or two short, warm sentences Goose says back. No emoji spam."),
  clarifyingQuestion: z.string().nullable().describe("At most one useful question, or null when the goal is clear enough."),
  clarifyingOptions: z.array(z.string()).describe("Zero to three short tappable answers to the clarifying question."),
  draftMessage: z.string().nullable().describe("The outbound message in the sender's own voice, or null while clarifying."),
  audienceDescription: z.string().describe("Plain-language audience, e.g. 'students who build odd software for fun'."),
  audienceTags: z.array(z.string()).describe("Two to six lowercase interest tags taken from what the sender said."),
  intent: GooseIntent,
  sensitiveContentFlag: z.boolean().describe("True if the sender's own message mentions self-harm, crisis or danger."),
  wantedCount: z.number().int().nullable().describe("How many people they want to meet, 1–5: 'someone' → 1, 'a couple' → 2, 'a few' → 3, 'a group of friends' → 4, an explicit number → that number. Null if unclear."),
});
export type GooseChatModelOutput = z.infer<typeof GooseChatModelOutput>;

export const GooseChatTurn = GooseChatModelOutput.extend({
  clarifyingOptions: z.array(z.string().min(1).max(60)).max(3),
  draftMessage: z.string().min(1).max(2000).nullable(),
  audienceDescription: z.string().min(1).max(200),
  audienceTags: z.array(z.string().min(1).max(40)).max(6),
  /** Whether Claude or the deterministic fallback produced this turn. Shown in dev only. */
  source: z.enum(["claude", "fallback"]),
});
export type GooseChatTurn = z.infer<typeof GooseChatTurn>;
