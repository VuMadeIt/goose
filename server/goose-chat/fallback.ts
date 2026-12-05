/**
 * Deterministic goose chat. Used when no model is configured or the model call fails
 * (spec §10: "LLM failure yields recoverable draft/target fallback"). Pure: safe in the browser too.
 */
import type { ChatLine, GooseChatTurn, GooseIntent } from "./schema";

/** Asked when Goose knows the interest but not what the sender wants to do about it. */
export const INTENT_QUESTION = "What would feel best?";
export const INTENT_OPTIONS = ["Do it together", "Learn from someone", "Just talk about it"];
/** Asked when Goose can't tell what the people should be into. Free text, no options. */
export const INTEREST_QUESTION = "What should they be into? A hobby, a project, a place you're from — anything you'd happily share.";
/** Kept for older callers and tests. */
export const DEFAULT_CLARIFYING_QUESTION = INTENT_QUESTION;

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
  [/\brun(ning|ners?)?\b|\bmarathon/, "running"],
  [/\bcook|\bbak(e|ing)\b/, "cooking"],
  [/\bbooks?\b|\bread(ing)?\b/, "reading"],
  [/\bbowl(ing|ers?)?\b/, "bowling"],
  [/\bcontent creat|\bcreators?\b|\bshort[- ]form\b|\btiktok|\byoutube|\breels\b|\bvlog/, "content creation"],
  [/\bstart-?ups?\b|\bco-?founders?\b|\bfounders?\b|\bentrepreneur/, "startups"],
  [/\bfilm photograph/, "film photography"],
  [/\bphotograph|\bphotos?\b|\bcameras?\b/, "photography"],
  [/\bfilm ?mak|\bshort films?\b|\bmovies?\b|\bcinema/, "filmmaking"],
  [/\bbasketball|\bhoops\b/, "basketball"],
  [/\bsoccer\b|\bfootball\b/, "soccer"],
  [/\bmachine learning\b|\bai\b|\bml\b|\bllms?\b/, "machine learning"],
  [/\bui\b|\bux\b|\bfigma\b|\bproduct design/, "ui design"],
  [/\bfashion|\bthrift|\bvintage\b/, "fashion"],
  [/\bchess\b/, "chess"],
  [/\banime\b|\bmanga\b|\bcosplay/, "anime"],
  [/\byoga\b|\bpilates\b/, "yoga"],
  [/\bgym\b|\bpowerlift|\bweightlift|\bworking out\b/, "gym"],
  [/\brobot|\barduino\b|\b3d print|\bdrones?\b/, "robotics"],
  [/\bvolunteer/, "volunteering"],
  [/\blanguage exchange\b|\bspanish\b|\bfrench\b|\bpractice (a )?language/, "language exchange"],
  [/\bdanc(e|ing|er)/, "dance"],
  [/\bcycl(ing|ist)\b|\bbik(e|es|ing)\b/, "cycling"],
  [/\bhik(e|es|ing)\b|\bcamping\b/, "hiking"],
  [/\bpodcast/, "podcasting"],
  [/\bcoffee\b|\bcafes?\b/, "coffee"],
  [/\besports?\b|\bvalorant\b|\bleague of legends\b/, "esports"],
  [/\btheat(re|er)\b|\bimprov\b|\bacting\b|\bmusicals?\b/, "theatre"],
  [/\bfintech\b|\bfinance\b|\binvesting\b/, "finance"],
  [/\bmarketing\b/, "marketing"],
  [/\bdata scien|\bdata analy/, "data science"],
];

/** Free-form interests: "who enjoy bowling", "into film photography", "interested in chess". */
const INTEREST_PHRASE =
  /\b(?:enjoys?|enjoying|likes?|loves?|into|interested in|passionate about|obsessed with|plays?|playing|does|do|practices?|learning|learn|getting into|good at|fan of|fans of)\s+([a-z][a-z' -]{1,40})/g;
const STOP = new Set([
  "a", "an", "the", "some", "it", "things", "stuff", "people", "someone", "anyone", "me", "my", "with", "and", "or", "too", "also",
  "same", "together", "lot", "lots", "like", "just", "really", "to", "for", "who", "that", "this", "them", "friends", "new", "of",
]);

function phraseTags(t: string): string[] {
  const out: string[] = [];
  for (const m of t.matchAll(INTEREST_PHRASE)) {
    const words = m[1]
      .split(/\s+(?:and|or|but|because|so|with|who|to|for|in|at|on|near|around)\s+|[,.!?;]/)[0]
      .split(/\s+/)
      .filter((w) => w && !STOP.has(w))
      .slice(0, 3);
    const phrase = words.join(" ").trim();
    if (phrase.length >= 3) out.push(phrase);
  }
  return out;
}

const SENSITIVE = /\b(kill myself|suicid|self[- ]?harm|hurt myself|end my life|overdos|abus(e|ed|ing) me|in danger)\b/i;

export function extractTags(text: string): string[] {
  const t = text.toLowerCase();
  const matched = TAG_RULES.filter(([re]) => re.test(t)).map(([, tag]) => tag);
  // The specific tag wins: "film photography", not also "photography".
  const tags = matched.filter((k) => !matched.some((j) => j !== k && j.endsWith(` ${k}`)));
  // A free-form phrase that only repeats a known tag adds nothing.
  for (const p of phraseTags(t)) if (!tags.some((k) => k.includes(p) || p.includes(k.split(" ")[0]))) tags.push(p);
  return [...new Set(tags)].slice(0, 6);
}

export function inferIntent(text: string): GooseIntent | null {
  const t = text.toLowerCase();
  if (/build with|to build\b|collaborat|make (something|things) together|co-?found|team ?up/.test(t)) return "build_with";
  if (/learn from|learn (how|to)\b|mentor|teach me|advice from|show me how|learn\b/.test(t)) return "learn_from";
  if (/understand|someone who gets|relate|talk (to|about)|vent|been through|chat about/.test(t)) return "understand";
  if (/\bmeet\b|make friends|hang out|new friends|group of|friends? (who|to|that)|people to\b|someone to (play|go|join|do)|together|buddy|partner\b|crew\b/.test(t)) return "meet";
  return null;
}

/** Tappable answers map straight onto an intent. */
const OPTION_INTENT: Record<string, GooseIntent> = {
  "do it together": "meet",
  "learn from someone": "learn_from",
  "just talk about it": "understand",
};

function describeAudience(tags: string[], intent: GooseIntent): string {
  const interest = tags.length ? `people into ${tags.slice(0, 3).join(", ")}` : "people in your extended circle";
  switch (intent) {
    case "build_with": return `${interest} who might want to build something together`;
    case "learn_from": return `${interest} who could share what they know`;
    case "understand": return `${interest} who'd understand`;
    case "meet": return `${interest} who'd like to meet up`;
    default: return interest;
  }
}

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };

/** How many people the sender wants, from their own words. Null when they didn't say. */
export function wantedCountFrom(text: string): number | null {
  const t = text.toLowerCase();
  const n = t.match(/\b([1-9]|one|two|three|four|five)\s+(?:new\s+)?(?:people|persons?|friends?|folks|others|bowlers|players|buddies)\b/);
  if (n) return Math.min(5, NUMBER_WORDS[n[1]] ?? Number(n[1]));
  if (/\b(a couple|couple of|two)\b/.test(t)) return 2;
  if (/\b(a group|group of|crew|squad|team|bunch of)\b/.test(t)) return 4;
  if (/\b(a few|few people|some people|friends|people)\b/.test(t)) return 3;
  if (/\b(someone|somebody|a person|one person|a friend|a buddy|a partner|a mentor)\b/.test(t)) return 1;
  return null;
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 2000);
const list = (tags: string[]) => (tags.length <= 1 ? tags.join("") : `${tags.slice(0, -1).join(", ")} and ${tags.at(-1)}`);

/**
 * The message strangers will read, in the sender's voice and addressed to them. Built only from
 * the interests and intent the sender stated; the sender edits it on the release card.
 */
export function draftFor(goal: string, tags: string[], intent: GooseIntent, group: boolean): string {
  if (!tags.length) return tidy(goal);
  const what = list(tags.slice(0, 2));
  const who = group ? "a few people" : "someone";
  switch (intent) {
    case "meet": return `Hi! I'm looking for ${who} who enjoy${group ? "" : "s"} ${what} and might want to get together for it sometime. Up for it?`;
    case "build_with": return `Hi! I'm looking for ${who} into ${what} who'd want to build something together. Interested?`;
    case "learn_from": return `Hi! I'm getting into ${what} and would love to learn from someone who knows it. Open to a quick chat?`;
    case "understand": return `Hi! I'm looking for ${who} who gets ${what}. Would you be up for a chat about it?`;
    default: return `Hi! I'm looking for ${who} into ${what}. Would you be up for a chat?`;
  }
}

export function fallbackTurn(messages: ChatLine[], clarificationAsked: boolean): GooseChatTurn {
  const allUser = messages.filter((m) => m.role === "user").map((m) => m.text);
  const latest = allUser.at(-1) ?? "";
  const sensitive = SENSITIVE.test(latest);
  // Only lines after the last crisis message count toward a draft: Goose never drafts crisis text.
  const lastSensitive = allUser.findLastIndex((t) => SENSITIVE.test(t));
  const userLines = sensitive ? [latest] : allUser.slice(lastSensitive + 1);
  const goal = userLines[0] ?? "";
  const all = userLines.join(" \n ");
  // Tapped options carry intent, not interests; an answer to the interest question is the interest.
  const answeredInterest = answerTo(messages, INTEREST_QUESTION);
  const tags = [...new Set([
    ...extractTags(userLines.filter((l) => !OPTION_INTENT[l.trim().toLowerCase()]).join(" \n ")),
    ...(answeredInterest ? asTags(answeredInterest) : []),
  ])].slice(0, 6);
  const optionIntent = OPTION_INTENT[latest.trim().toLowerCase()];
  const intent: GooseIntent = optionIntent ?? inferIntent(latest) ?? inferIntent(all) ?? "other";
  const group = /\bgroup\b|\bfriends\b|\bpeople\b|\bcrew\b|\bfew\b|\bteam\b/i.test(all);
  const base = { audienceDescription: describeAudience(tags, intent), audienceTags: tags, intent, wantedCount: wantedCountFrom(all), source: "fallback" as const };

  if (sensitive) {
    return {
      ...base,
      gooseReply: "That sounds heavy. If you're not safe right now, please reach out to someone you trust or a local crisis line. I'm here if you'd like to write something to send.",
      clarifyingQuestion: null, clarifyingOptions: [], draftMessage: null, sensitiveContentFlag: true,
    };
  }

  // Ask only when the answer changes who receives it, and only once.
  if (!clarificationAsked) {
    if (!tags.length) {
      return { ...base, gooseReply: "Honk. Tell me a bit more so I fly to the right ponds.", clarifyingQuestion: INTEREST_QUESTION, clarifyingOptions: [], draftMessage: null, sensitiveContentFlag: false };
    }
    if (intent === "other") {
      return { ...base, gooseReply: `${cap(tags[0])}. Good taste.`, clarifyingQuestion: INTENT_QUESTION, clarifyingOptions: INTENT_OPTIONS, draftMessage: null, sensitiveContentFlag: false };
    }
  }

  return {
    ...base,
    gooseReply: tags.length ? "Here's what I'd carry. Change anything you like before I go." : "I'll carry your words as they are. Change anything you like before I go.",
    clarifyingQuestion: null, clarifyingOptions: [],
    draftMessage: draftFor(goal, tags, intent, group).slice(0, 2000),
    sensitiveContentFlag: false,
  };
}

/** The sender's reply to a given goose question, if any. */
function answerTo(messages: ChatLine[], question: string): string | null {
  const i = messages.findLastIndex((m) => m.role === "goose" && m.text === question);
  return i >= 0 ? (messages.slice(i + 1).find((m) => m.role === "user")?.text ?? null) : null;
}

/** "film photography, chess and jazz" → ["film photography", "chess", "jazz"]. */
function asTags(answer: string): string[] {
  const fromPhrases = extractTags(answer);
  if (fromPhrases.length) return fromPhrases;
  return answer
    .toLowerCase()
    .split(/,|\band\b|\bor\b|[.;!?\n]/)
    .map((p) => p.split(/\s+/).filter((w) => w && !STOP.has(w)).slice(0, 3).join(" "))
    .filter((p) => p.length >= 3)
    .slice(0, 3);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
