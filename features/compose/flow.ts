/**
 * Compose flow state (W2). Pure reducer: chat → (one clarifying question) → discovery →
 * release card → release. The scene reads `phase` to pick goose animation states.
 */
import type { DiscoveryGoal, DiscoveryResult } from "@/shared/contracts";
import { DEFAULT_EXPIRY_CHOICE, type ExpiryChoice } from "@/server/bottles/expiry";
import { defaultSelection } from "@/server/bottles/preview";
import type { ChatLine, GooseChatTurn } from "@/server/goose-chat/schema";

export type ComposePhase =
  | "idle" // nothing typed yet
  | "thinking" // waiting on goose chat
  | "clarifying" // goose asked its one question
  | "searching" // discovery running
  | "review" // release card visible
  | "releasing"
  | "released"
  | "error";

export type ComposeState = {
  phase: ComposePhase;
  transcript: ChatLine[];
  clarificationAsked: boolean;
  turn: GooseChatTurn | null;
  goal: DiscoveryGoal | null;
  result: DiscoveryResult | null;
  body: string;
  audienceDescription: string;
  selected: string[];
  expiry: ExpiryChoice;
  bottleId: string | null;
  error: string | null;
};

export type ComposeAction =
  | { type: "user_said"; text: string }
  | { type: "goose_replied"; turn: GooseChatTurn }
  | { type: "discovered"; result: DiscoveryResult }
  | { type: "edit_body"; body: string }
  | { type: "edit_audience"; text: string }
  | { type: "toggle_candidate"; id: string }
  | { type: "set_expiry"; expiry: ExpiryChoice }
  | { type: "release_started" }
  | { type: "released"; bottleId: string }
  | { type: "failed"; message: string; backTo: ComposePhase }
  | { type: "back_to_chat" }
  | { type: "reset" };

export const initialComposeState: ComposeState = {
  phase: "idle", transcript: [], clarificationAsked: false, turn: null, goal: null, result: null,
  body: "", audienceDescription: "", selected: [], expiry: DEFAULT_EXPIRY_CHOICE, bottleId: null, error: null,
};

export const MAX_RECIPIENTS = 5;

export function composeReducer(s: ComposeState, a: ComposeAction): ComposeState {
  switch (a.type) {
    case "user_said":
      return { ...s, phase: "thinking", error: null, transcript: [...s.transcript, { role: "user", text: a.text }] };
    case "goose_replied": {
      const t = a.turn;
      const lines: ChatLine[] = [{ role: "goose", text: t.gooseReply }];
      if (t.clarifyingQuestion) lines.push({ role: "goose", text: t.clarifyingQuestion });
      const transcript = [...s.transcript, ...lines];
      if (t.clarifyingQuestion) return { ...s, phase: "clarifying", transcript, turn: t, clarificationAsked: true };
      if (!t.draftMessage) return { ...s, phase: "idle", transcript, turn: t };
      // Discovery sees the draft the sender will approve, never the private chat (AGENTS.md).
      const goal: DiscoveryGoal = {
        goal: t.draftMessage,
        audience: { description: t.audienceDescription, tags: t.audienceTags, intent: t.intent, directFriendsOnly: false, ...(t.wantedCount ? { wantedCount: t.wantedCount } : {}) },
      };
      return { ...s, phase: "searching", transcript, turn: t, goal, body: t.draftMessage, audienceDescription: t.audienceDescription, result: null, selected: [] };
    }
    case "discovered":
      return { ...s, phase: "review", result: a.result, selected: defaultSelection(a.result.candidates, MAX_RECIPIENTS) };
    case "edit_body":
      return { ...s, body: a.body.slice(0, 2000) };
    case "edit_audience":
      return { ...s, audienceDescription: a.text.slice(0, 200) };
    case "toggle_candidate": {
      if (s.selected.includes(a.id)) return { ...s, selected: s.selected.filter((x) => x !== a.id) };
      if (s.selected.length >= MAX_RECIPIENTS) return s;
      // Release refuses candidates without evidence, so they can't be picked.
      if (!s.result?.candidates.some((c) => c.candidateRowId === a.id && c.evidence.length > 0)) return s;
      return { ...s, selected: [...s.selected, a.id] };
    }
    case "set_expiry":
      return { ...s, expiry: a.expiry };
    case "release_started":
      return { ...s, phase: "releasing", error: null };
    case "released":
      return { ...s, phase: "released", bottleId: a.bottleId };
    case "failed":
      return { ...s, phase: a.backTo, error: a.message };
    case "back_to_chat":
      // A rephrase is a fresh conversation: old lines must not leak into the next draft.
      return { ...initialComposeState, expiry: s.expiry };
    case "reset":
      return initialComposeState;
  }
}

/** Why the release button is disabled, or null when the sender can release. */
export function releaseBlocker(s: ComposeState): string | null {
  if (s.phase !== "review") return "Not ready yet";
  if (!s.body.trim()) return "Write a message first";
  if (!s.audienceDescription.trim()) return "Describe who it's for";
  if (!s.result || s.result.candidates.length === 0) return "No one in reach yet";
  if (s.selected.length === 0) return "Pick at least one person";
  return null;
}
