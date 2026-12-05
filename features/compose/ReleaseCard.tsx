"use client";
import { useState } from "react";
import type { Candidate } from "@/shared/contracts";
import type { ExpiryChoice } from "@/server/bottles/expiry";
import { summarizeReach } from "@/server/bottles/preview";
import { ExpiryPicker } from "./ExpiryPicker";
import { MAX_RECIPIENTS, type ComposeAction, type ComposeState } from "./flow";
import { MatchResearchPanel } from "@/features/world/islands/MatchResearchPanel";
import { routeLine, whyBullets } from "./matchCopy";

type Props = {
  state: ComposeState;
  dispatch: (a: ComposeAction) => void;
  onRelease: () => void;
  blocker: string | null;
  /** Offer "Research this match" under each person's "Why?" (needs the real discovery API). */
  research?: boolean;
};

function expiryText(e: ExpiryChoice) {
  if (e.kind === "custom") return `Expires ${new Date(e.at).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}`;
  return `Expires in ${e.hours} ${e.hours === 1 ? "hour" : "hours"}`;
}

/**
 * "Your message is ready" (spec §2 step 4): the exact message, who it reaches, when it expires,
 * one button. The sender approves all four before anything leaves.
 */
export function ReleaseCard({ state, dispatch, onRelease, blocker, research = false }: Props) {
  const [editExpiry, setEditExpiry] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const { result } = state;
  if (!result) return null;
  const releasing = state.phase === "releasing";
  const isFixture = result.source === "fixture" || result.limitations.some((l) => /fixture/i.test(l));
  const empty = result.candidates.length === 0;
  const reach = summarizeReach(result.candidates, state.selected);
  const notes = result.limitations.filter((l) => !/fixture/i.test(l));

  return (
    <section
      aria-label="Your message is ready"
      className="pointer-events-auto mx-auto flex max-h-[60dvh] w-full max-w-md flex-col overflow-hidden rounded-[1.75rem] md:max-h-[calc(100dvh-5rem)] border border-white/80 bg-gradient-to-b from-[#fffaf2]/95 to-[#fdf0e4]/95 text-ui-ink shadow-[0_18px_50px_-12px_rgba(60,40,70,0.45)] backdrop-blur-md"
    >
      {/* On phones the card is capped so the islands stay in view; the details scroll, the button doesn't. */}
      <div className="min-h-0 overflow-y-auto px-5 pt-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight">{empty ? "No one to carry this to yet" : "Your message is ready"}</h2>
          {isFixture && <span className="rounded-full bg-lavender-haze/40 px-2 py-0.5 text-[10px] text-ui-ink">demo data</span>}
        </div>

        {empty ? (
          <p className="mt-2 text-sm text-ui-muted">
            Goose couldn&apos;t find anyone for this. Try other words, or ask a friend to pass it on.
          </p>
        ) : (
          <>
            <label className="mt-3 block">
              <span className="sr-only">Message</span>
              <textarea
                value={state.body}
                onChange={(e) => dispatch({ type: "edit_body", body: e.target.value })}
                rows={3}
                maxLength={2000}
                disabled={releasing}
                className="w-full resize-none rounded-2xl border border-[#ead9c6] bg-white/80 px-3.5 py-2.5 text-[15px] leading-snug shadow-inner focus:border-deep-water/50 focus:outline-none"
              />
            </label>

            <fieldset className="mt-2 min-w-0">
              <legend className="sr-only">Who Goose carries it to</legend>
              <ul className="space-y-1.5">
                {result.candidates.map((c) => (
                  <MatchRow
                    key={c.candidateRowId}
                    c={c}
                    checked={state.selected.includes(c.candidateRowId)}
                    full={!state.selected.includes(c.candidateRowId) && state.selected.length >= MAX_RECIPIENTS}
                    disabled={releasing}
                    open={open === c.candidateRowId}
                    onOpen={() => setOpen((o) => (o === c.candidateRowId ? null : c.candidateRowId))}
                    onToggle={() => dispatch({ type: "toggle_candidate", id: c.candidateRowId })}
                    research={research && result.runId ? { runId: result.runId, goal: state.goal?.goal ?? null } : null}
                  />
                ))}
              </ul>
            </fieldset>

            <div className="mt-3 space-y-1 text-sm">
              <p className="flex items-center gap-2">
                <span aria-hidden>👥</span>
                {reach.selected === 0
                  ? "No one picked yet"
                  : `${reach.selected} ${reach.selected === 1 ? "person" : "people"} · through ${reach.intermediaries} ${reach.intermediaries === 1 ? "friend" : "friends"}`}
              </p>
              <p className="flex items-center gap-2">
                <span aria-hidden>⏱</span>
                {expiryText(state.expiry)}
                <button type="button" onClick={() => setEditExpiry((v) => !v)} disabled={releasing} className="text-xs text-deep-water underline-offset-2 hover:underline">
                  {editExpiry ? "done" : "change"}
                </button>
              </p>
              {editExpiry && <ExpiryPicker value={state.expiry} onChange={(expiry) => dispatch({ type: "set_expiry", expiry })} />}
              {notes.length > 0 && <p className="text-xs text-ui-muted">{notes[0]}</p>}
            </div>
          </>
        )}
      </div>

      <div className="mt-3 flex shrink-0 flex-col gap-1.5 px-5 pb-4">
        {!empty && (
          <button
            type="button"
            onClick={onRelease}
            disabled={!!blocker || releasing}
            title={blocker ?? undefined}
            className="w-full rounded-2xl bg-gradient-to-b from-[#2f7f8c] to-deep-water py-3 text-base font-semibold text-white shadow-[0_8px_20px_-6px_rgba(31,90,110,0.7)] transition hover:brightness-110 active:translate-y-px disabled:opacity-40"
          >
            {releasing ? "Goose is taking off…" : "Release Goose"}
          </button>
        )}
        {blocker && !releasing && !empty && <p className="text-center text-xs text-ui-muted">{blocker}</p>}
        <button type="button" onClick={() => dispatch({ type: "back_to_chat" })} disabled={releasing} className="mx-auto rounded-full px-3 py-1 text-sm text-ui-muted hover:text-ui-ink">
          {empty ? "Try other words" : "Back"}
        </button>
        {state.error && (
          <p role="alert" className="text-center text-sm text-ui-ink">
            {state.error}
          </p>
        )}
      </div>
    </section>
  );
}

/** One person Goose found: name, how they connect, and (tap) why Goose kept them. No scores. */
function MatchRow({ c, checked, full, disabled, open, onOpen, onToggle, research }: { c: Candidate; checked: boolean; full: boolean; disabled: boolean; open: boolean; onOpen: () => void; onToggle: () => void; research: { runId: string; goal: string | null } | null }) {
  const noEvidence = c.evidence.length === 0;
  return (
    <li className={`rounded-2xl border px-3 py-2 transition ${checked ? "border-[#f0c9a4] bg-white/90 shadow-sm" : "border-transparent bg-white/50"} ${full || noEvidence ? "opacity-55" : ""}`}>
      <div className="flex items-center gap-2.5">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled || full || noEvidence}
          onChange={onToggle}
          aria-label={`Send to ${c.displayLabel}`}
          className="size-4 shrink-0 accent-deep-water"
        />
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#ffd9b8] to-[#f2b99a] text-xs font-semibold text-ui-ink">
          {initials(c.displayLabel)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{c.displayLabel}</span>
          <span className="block truncate text-xs text-ui-muted">{noEvidence ? "Not enough to go on yet" : routeLine(c)}</span>
        </span>
        {!noEvidence && (
          <button type="button" onClick={onOpen} aria-expanded={open} className="shrink-0 rounded-full px-2 py-0.5 text-xs text-deep-water hover:bg-white">
            {open ? "Hide" : "Why?"}
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2 pl-[3.25rem]">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ui-muted">Why Goose found them</p>
          <ul className="mt-1 space-y-0.5 text-xs">
            {whyBullets(c).map((b) => (
              <li key={b} className="flex gap-1.5">
                <span aria-hidden className="text-[#4f8a57]">✓</span>
                {b}
              </li>
            ))}
          </ul>
          {research && <MatchResearchPanel runId={research.runId} candidateRowId={c.candidateRowId} goal={research.goal} />}
        </div>
      )}
    </li>
  );
}

function initials(label: string) {
  const t = label.replace(/^@/, "").split(/[\s._]+/).filter(Boolean);
  return ((t[0]?.[0] ?? "?") + (t[1]?.[0] ?? "")).toUpperCase();
}
