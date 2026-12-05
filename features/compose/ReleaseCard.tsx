"use client";
import type { DiscoveryResult } from "@/shared/contracts";
import { summarizeReach } from "@/server/bottles/preview";
import { ExpiryPicker } from "./ExpiryPicker";
import { MAX_RECIPIENTS, type ComposeAction, type ComposeState } from "./flow";

type Props = {
  state: ComposeState;
  dispatch: (a: ComposeAction) => void;
  onRelease: () => void;
  blocker: string | null;
};

function reachLine(result: DiscoveryResult, selected: string[]) {
  const r = summarizeReach(result.candidates, selected);
  if (r.selected === 0) return "No one selected yet";
  const people = `${r.selected} ${r.selected === 1 ? "person" : "people"}`;
  const via = `${r.intermediaries} ${r.intermediaries === 1 ? "friend" : "friends"}`;
  const fwd = r.viaForward ? ` · ${r.viaForward} only if a friend passes it on` : "";
  return `Reaches ${people} through ${via}${fwd}`;
}

/** Editable release card (spec §2 step 4). Sits above the composer, never over the goose. */
export function ReleaseCard({ state, dispatch, onRelease, blocker }: Props) {
  const { result } = state;
  if (!result) return null;
  const releasing = state.phase === "releasing";
  const isFixture = result.source === "fixture" || result.limitations.some((l) => /fixture/i.test(l));
  const empty = result.candidates.length === 0;

  return (
    <section
      aria-label="Release card"
      className="pointer-events-auto mx-auto w-full max-w-xl rounded-2xl border border-white/70 bg-white/85 p-4 text-ui-ink shadow-lg backdrop-blur-md"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Goose will carry this</h2>
        {isFixture && <span className="rounded-full bg-lavender-haze/40 px-2 py-0.5 text-[11px] text-ui-ink">Fixture data · not real people</span>}
      </div>

      <label className="block">
        <span className="sr-only">Message</span>
        <textarea
          value={state.body}
          onChange={(e) => dispatch({ type: "edit_body", body: e.target.value })}
          rows={3}
          maxLength={2000}
          disabled={releasing}
          className="w-full resize-none rounded-xl border border-ui-muted/20 bg-goose-cream/60 px-3 py-2 text-[15px] leading-snug focus:border-deep-water/50 focus:outline-none"
        />
      </label>
      <p className="mt-1 text-xs text-ui-muted">Only this message is sent. Your chat with Goose stays private.</p>

      <label className="mt-3 flex items-center gap-2 text-sm">
        <span className="shrink-0 text-ui-muted">For</span>
        <input
          value={state.audienceDescription}
          onChange={(e) => dispatch({ type: "edit_audience", text: e.target.value })}
          disabled={releasing}
          maxLength={200}
          className="min-w-0 flex-1 border-b border-ui-muted/30 bg-transparent py-0.5 focus:border-deep-water focus:outline-none"
        />
      </label>

      {empty ? (
        <div className="mt-3 rounded-xl bg-ui-background px-3 py-2 text-sm">
          <p className="font-medium">Goose couldn&apos;t find anyone for this yet, so there&apos;s no one to carry it to.</p>
          <p className="mt-1 text-ui-muted">
            Goose only flies to friends of your friends who share this interest. Try broader words, or add friends in Network so Goose has more ponds to visit.
          </p>
          {isFixture && (
            <p className="mt-1 text-xs text-ui-muted">
              Dev: only fixture people exist right now, into indie games, game design, software projects and building weird things. Real search arrives with discovery (L1/L2).
            </p>
          )}
        </div>
      ) : (
        <fieldset className="mt-3">
          <legend className="text-sm text-ui-muted">{reachLine(result, state.selected)}</legend>
          <ul className="mt-1.5 space-y-1">
            {result.candidates.map((c) => {
              const checked = state.selected.includes(c.candidateRowId);
              const full = !checked && state.selected.length >= MAX_RECIPIENTS;
              const noEvidence = c.evidence.length === 0;
              return (
                <li key={c.candidateRowId}>
                  <label className={`flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-ui-background ${full || noEvidence ? "opacity-50" : ""}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={releasing || full || noEvidence}
                      onChange={() => dispatch({ type: "toggle_candidate", id: c.candidateRowId })}
                      className="mt-1 accent-deep-water"
                    />
                    <span className="text-sm">
                      <span className="font-medium">{c.displayLabel}</span>
                      {c.deliveryChannel === "forwarded" && <span className="ml-1.5 text-xs text-ui-muted">via a friend</span>}
                      {noEvidence ? (
                        <span className="ml-1.5 text-xs text-ui-muted">not enough to go on yet</span>
                      ) : (
                        !c.isStrong && <span className="ml-1.5 text-xs text-ui-muted">weak match</span>
                      )}
                      <span className="block text-xs text-ui-muted">{c.explanation}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      {!empty && result.limitations.filter((l) => !/fixture/i.test(l)).length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-ui-muted">
          {result.limitations.filter((l) => !/fixture/i.test(l)).map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-ui-muted">
          <span>Expires</span>
          <ExpiryPicker value={state.expiry} onChange={(expiry) => dispatch({ type: "set_expiry", expiry })} />
        </div>
        <div className="flex items-center gap-2">
          {blocker && !releasing && !empty && <span className="text-xs text-ui-muted">{blocker}</span>}
          <button type="button" onClick={() => dispatch({ type: "back_to_chat" })} disabled={releasing} className="rounded-full px-3 py-1.5 text-sm text-ui-muted hover:text-ui-ink">
            {empty ? "Try other words" : "Back"}
          </button>
          {!empty && (
          <button
            type="button"
            onClick={onRelease}
            disabled={!!blocker || releasing}
            title={blocker ?? undefined}
            className="rounded-full bg-deep-water px-4 py-1.5 text-sm font-medium text-white shadow-sm transition hover:bg-deep-water/90 disabled:opacity-40"
          >
            {releasing ? "Releasing…" : "Release"}
          </button>
          )}
        </div>
      </div>
      {state.error && (
        <p role="alert" className="mt-2 text-sm text-ui-ink">
          {state.error}
        </p>
      )}
    </section>
  );
}
