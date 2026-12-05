"use client";
import { useEffect, useRef, useState } from "react";
import type { ChatLine } from "@/server/goose-chat/schema";
import type { ComposePhase } from "./flow";
import { useSpeechInput } from "./useSpeechInput";

type Props = {
  phase: ComposePhase;
  transcript: ChatLine[];
  options: string[];
  error: string | null;
  onSay: (text: string) => void;
  /** Called on focus/typing so the scene can play `listening`. */
  onListening?: (listening: boolean) => void;
};

const PLACEHOLDER: Partial<Record<ComposePhase, string>> = {
  idle: "Who would you like to meet? e.g. friends who love bowling",
  clarifying: "Or answer in your own words…",
  thinking: "Goose is thinking…",
  searching: "Goose is looking around the lake…",
};

/** Bottom-center composer with a compact translucent transcript (spec §3). */
export function Composer({ phase, transcript, options, error, onSay, onListening }: Props) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  const voice = useSpeechInput(setText);
  const busy = phase === "thinking" || phase === "searching" || phase === "releasing";
  const hidden = phase === "review" || phase === "releasing" || phase === "released";

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [transcript.length]);

  function submit(value: string) {
    if (!value.trim() || busy) return;
    if (voice.listening) voice.stop();
    onSay(value);
    setText("");
  }

  const recent = transcript.slice(-4);

  return (
    <div className="pointer-events-auto mx-auto flex w-full max-w-xl flex-col gap-2">
      {recent.length > 0 && !hidden && (
        <ol ref={listRef} aria-label="Conversation with Goose" aria-live="polite" className="flex max-h-48 flex-col gap-1.5 overflow-y-auto px-1">
          {recent.map((l, i) => (
            <li
              key={transcript.length - recent.length + i}
              className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-sm shadow-sm backdrop-blur-sm ${
                l.role === "user" ? "self-end bg-white/75 text-ui-ink" : "self-start bg-goose-cream/85 text-ui-ink"
              }`}
            >
              {l.role === "goose" && <span className="sr-only">Goose: </span>}
              {l.text}
            </li>
          ))}
        </ol>
      )}

      {phase === "clarifying" && options.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Suggested answers">
          {options.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => submit(o)}
              className="rounded-full border border-deep-water/25 bg-white/70 px-3 py-1 text-sm text-ui-ink backdrop-blur-sm transition hover:bg-white focus-visible:outline-2 focus-visible:outline-deep-water"
            >
              {o}
            </button>
          ))}
        </div>
      )}

      {voice.error && !hidden && (
        <p role="status" className="text-center text-xs text-ui-muted">
          {voice.error}
        </p>
      )}

      {error && !hidden && (
        <p role="alert" className="text-center text-sm text-ui-ink">
          {error}
        </p>
      )}

      {!hidden && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(text);
          }}
          className="flex items-center gap-2 rounded-full border border-white/60 bg-white/80 py-1.5 pl-4 pr-1.5 shadow-md backdrop-blur-md"
        >
          <label htmlFor="goose-composer" className="sr-only">
            Message to Goose
          </label>
          <input
            id="goose-composer"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={() => onListening?.(true)}
            onBlur={() => onListening?.(false)}
            disabled={busy}
            maxLength={2000}
            autoComplete="off"
            placeholder={PLACEHOLDER[phase] ?? PLACEHOLDER.idle}
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ui-ink placeholder:text-ui-muted focus:outline-none disabled:opacity-70"
          />
          {voice.supported && (
            <button
              type="button"
              onClick={() => {
                if (voice.listening) voice.stop();
                else {
                  onListening?.(true);
                  voice.start(text);
                }
              }}
              disabled={busy}
              aria-pressed={voice.listening}
              aria-label={voice.listening ? "Stop listening" : "Speak to Goose"}
              title={voice.listening ? "Stop listening" : "Speak to Goose"}
              className={`grid size-8 shrink-0 place-items-center rounded-full transition disabled:opacity-40 ${
                voice.listening ? "animate-pulse bg-sunset-apricot text-ui-ink" : "text-ui-muted hover:bg-ui-background hover:text-ui-ink"
              }`}
            >
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
            </button>
          )}
          <button
            type="submit"
            disabled={busy || !text.trim()}
            className="rounded-full bg-deep-water px-4 py-1.5 text-sm font-medium text-white transition hover:bg-deep-water/90 disabled:opacity-40"
          >
            {busy ? "…" : "Tell Goose"}
          </button>
        </form>
      )}
    </div>
  );
}
