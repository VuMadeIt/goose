/**
 * Deterministic goose chat. Used when no model is configured or the model call fails
 * (spec §10: "LLM failure yields recoverable draft/target fallback"). Pure: safe in the browser too.
 */
import type { ChatLine, GooseChatTurn, GooseIntent } from "./schema";

export const DEFAULT_CLARIFYING_QUESTION = "Are you looking for someone to build with, or just someone who understands?";
const DEFAULT_OPTIONS = ["Someone to build with", "Someone who understands"];

/** Keyword → tag. Tags mirror the interest vocabulary profiles use. */
const TAG_RULES: Array<[RegExp, string]> = [
  [/\bindie games?\b|\bvideo ?games?\b|\bgames?\b/, "indie games"],
  [/\bgame design\b|\bgame designer\b/, "game design"],
  [/\bgame dev(elopment)?\b/, "game development"],
  [/\bweird (things|stuff|projects)\b|\bbuilding\b|\btinker/, "building weird things"],
  [/\bsoftware\b|\bcod(e|ing)\b|\bprogramm|\bside projects?\b|\bapps?\b/, "software projects"],
  [/\bpoe(m|t|try)/, "poetry"],
  [/\bgarden/, "gardening"],
  [/\bmusic|\bband\b|\bsongs?\b/, "music"],
  [/\bdraw|\bpaint|\billustrat|\bart\b/, "art"],
  [/\bclimb|\bboulder/, "climbing"],
  [/\bmoved away\b|\bhomesick|\bmiss (my )?(friends|home)\b/, "moved away from home"],
  [/\buniversity\b|\bcollege\b|\bstudent/, "university"],
  [/\brun(ning)?\b|\bmarathon/, "running"],
  [/\bcook|\bbak(e|ing)\b/, "cooking"],
  [/\bbooks?\b|\bread(ing)?\b/, "reading"],
];

const SENSITIVE = /\b(kill myself|suicid|self[- ]?harm|hurt myself|end my life|overdos|abus(e|ed|ing) me|in danger)\b/i;

export function extractTags(text: string): string[] {
  const t = text.toLowerCase();
  const tags = TAG_RULES.filter(([re]) => re.test(t)).map(([, tag]) => tag);
  return [...new Set(tags)].slice(0, 6);
}

export function inferIntent(text: string): GooseIntent | null {
  const t = text.toLowerCase();
  if (/build with|to build\b|collaborat|make (something|things) together|co-?found|team ?up/.test(t)) return "build_with";
  if (/understand|someone who gets|relate|talk to|vent|been through/.test(t)) return "understand";
  if (/learn from|mentor|teach me|advice from|show me how/.test(t)) return "learn_from";
  if (/\bmeet\b|make friends|hang out|new friends/.test(t)) return "meet";
  return null;
}

function describeAudience(tags: string[], intent: GooseIntent): string {
  const interest = tags.length ? `people into ${tags.slice(0, 3).join(", ")}` : "people in your extended circle";
  switch (intent) {
    case "build_with": return `${interest} who might want to build something together`;
    case "learn_from": return `${interest} who could share what they know`;
    case "understand": return `${interest} who'd understand`;
    default: return interest;
  }
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 2000);

export function fallbackTurn(messages: ChatLine[], clarificationAsked: boolean): GooseChatTurn {
  const allUser = messages.filter((m) => m.role === "user").map((m) => m.text);
  const latest = allUser.at(-1) ?? "";
  const sensitive = SENSITIVE.test(latest);
  // Only lines after the last crisis message count toward a draft: Goose never drafts crisis text.
  const lastSensitive = allUser.findLastIndex((t) => SENSITIVE.test(t));
  const userLines = sensitive ? [latest] : allUser.slice(lastSensitive + 1);
  const goal = userLines[0] ?? "";
  const all = userLines.join(" \n ");
  const tags = extractTags(all);
  const latestIntent = inferIntent(latest);
  const intent: GooseIntent = latestIntent ?? inferIntent(all) ?? "other";

  if (sensitive) {
    return {
      gooseReply: "That sounds heavy. If you're not safe right now, please reach out to someone you trust or a local crisis line. I'm here if you'd like to write something to send.",
      clarifyingQuestion: null, clarifyingOptions: [], draftMessage: null,
      audienceDescription: describeAudience(tags, intent), audienceTags: tags, intent, sensitiveContentFlag: true, source: "fallback",
    };
  }

  if (!clarificationAsked && userLines.length === 1) {
    return {
      gooseReply: "Honk. I think I know a few ponds to try.",
      clarifyingQuestion: DEFAULT_CLARIFYING_QUESTION, clarifyingOptions: DEFAULT_OPTIONS, draftMessage: null,
      audienceDescription: describeAudience(tags, intent), audienceTags: tags, intent, sensitiveContentFlag: false, source: "fallback",
    };
  }

  return {
    gooseReply: "Here's what I'd carry. Change anything you like before I go.",
    clarifyingQuestion: null, clarifyingOptions: [], draftMessage: tidy(goal),
    audienceDescription: describeAudience(tags, intent), audienceTags: tags, intent, sensitiveContentFlag: false, source: "fallback",
  };
}
