"use client";
/** "Research this match" on a found island: a deeper look at one shortlisted person, on request. */
import { useState } from "react";

type Result = {
  label: string;
  summary: string;
  commonGround: string[];
  opener: string;
  sources: Array<{ kind: string; count: number }>;
  limitations: string[];
  source: "claude" | "fallback";
};

const SOURCE_TEXT: Record<string, (n: number) => string> = {
  shortlist_evidence: (n) => `${n} piece${n === 1 ? "" : "s"} of match evidence`,
  goose_profile: () => "their Goose profile",
  public_bio: () => "public bio",
  recent_posts: (n) => `${n} recent public post${n === 1 ? "" : "s"}`,
  linked_page: () => "the page they link to",
};

export function MatchResearchPanel({ runId, candidateRowId, goal }: { runId: string; candidateRowId: string; goal: string | null }) {
  const [state, setState] = useState<{ status: "idle" | "loading" | "done" | "error"; result?: Result; message?: string }>({ status: "idle" });
  const [copied, setCopied] = useState(false);

  async function run() {
    setState({ status: "loading" });
    try {
      const res = await fetch("/api/goose/research", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ runId, candidateRowId, ...(goal ? { goal } : {}) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((json as { message?: string }).message ?? "Research didn't work this time.");
      setState({ status: "done", result: json as Result });
    } catch (e) {
      setState({ status: "error", message: e instanceof Error ? e.message : "Research didn't work this time." });
    }
  }

  if (state.status === "idle" || state.status === "error")
    return (
      <div className="mt-3">
        <button type="button" onClick={run} className="w-full rounded-full bg-deep-water px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-deep-water/90">
          Research this match
        </button>
        {state.message && <p role="alert" className="mt-1.5 text-xs text-ui-ink">{state.message}</p>}
      </div>
    );

  if (state.status === "loading")
    return (
      <p role="status" className="mt-3 flex items-center gap-2 text-xs text-ui-muted">
        <span className="inline-block size-2 animate-pulse rounded-full bg-sunset-apricot" /> Goose is reading up on them…
      </p>
    );

  const r = state.result!;
  return (
    <div className="mt-3 space-y-2 border-t border-ui-muted/15 pt-3 text-xs">
      <p className="text-sm leading-snug">{r.summary}</p>
      {r.commonGround.length > 0 && (
        <ul className="space-y-0.5">
          {r.commonGround.map((t) => (
            <li key={t} className="flex gap-1.5"><span aria-hidden className="text-moss-accent">✿</span>{t}</li>
          ))}
        </ul>
      )}
      <div className="rounded-xl bg-goose-cream/70 p-2.5">
        <p className="text-[11px] uppercase tracking-wide text-ui-muted">Opener</p>
        <p className="mt-0.5 text-sm leading-snug">{r.opener}</p>
        <button
          type="button"
          onClick={() => navigator.clipboard?.writeText(r.opener).then(() => setCopied(true), () => {})}
          className="mt-1.5 rounded-full border border-deep-water/25 px-2.5 py-0.5 text-[11px] hover:bg-white"
        >
          {copied ? "Copied" : "Copy opener"}
        </button>
      </div>
      <p className="text-ui-muted">
        Read: {r.sources.length ? r.sources.map((s) => SOURCE_TEXT[s.kind]?.(s.count) ?? s.kind).join(", ") : "match evidence only"}.
        {r.source === "fallback" ? " Simple summary (no model key)." : ""}
      </p>
      {r.limitations.map((l) => (
        <p key={l} className="text-ui-muted">{l}</p>
      ))}
    </div>
  );
}
