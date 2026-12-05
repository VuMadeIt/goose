"use client";
/**
 * "Research this match" on a found island: a deeper look at one shortlisted person, on request.
 * Progress lines are the server's real steps as they run (streamed), never a timed animation.
 */
import { useEffect, useState } from "react";

type Step = { id: string; label: string; status: "started" | "done" | "skipped" };
type Result = {
  label: string;
  summary: string;
  commonGround: string[];
  opener: string;
  sources: Array<{ kind: string; count: number }>;
  limitations: string[];
  source: "claude" | "fallback";
  provider: "hikerapi" | "fixture" | "export" | null;
  why: { explanation: string; evidence: Array<{ sourceType: string; excerpt: string }> };
  route: { via: string | null; channel: "in_app" | "forwarded"; edgeKind: "friendship" | "observed_mutual" | null; verified: boolean };
  steps: Step[];
  cached?: boolean;
};

const SOURCE_TEXT: Record<string, (n: number) => string> = {
  shortlist_evidence: (n) => `${n} piece${n === 1 ? "" : "s"} of match evidence`,
  goose_profile: () => "their Goose profile",
  public_bio: () => "their public Instagram bio",
  recent_posts: (n) => `${n} recent public post${n === 1 ? "" : "s"}`,
  linked_page: () => "the page they link to",
};

const EVIDENCE_TEXT: Record<string, string> = { profile_interests: "Interests", bio: "Bio", caption: "Post", linked_page: "Linked page", interest_signal: "Signal" };

/** How the friend on this route gets the message to them. */
export function routeHelp(r: Result["route"], label: string, demo: boolean): string {
  const via = r.via ?? "A friend";
  if (r.channel === "in_app") return `${via} is friends with ${label} on Goose, so your goose lands straight in their Goose inbox, with a note that it came through ${via}.`;
  if (r.edgeKind === "observed_mutual")
    return `${via} and ${label} follow each other on Instagram${demo ? " (demo data)" : ""}. That isn't confirmed, so Goose asks ${via} first: they pass your message on only if they really know them.`;
  return `Goose asks ${via} to pass your message on. They confirm they know ${label} first.`;
}

export function MatchResearchPanel({ runId, candidateRowId, goal }: { runId: string; candidateRowId: string; goal: string | null }) {
  const [state, setState] = useState<{ status: "idle" | "loading" | "done" | "error"; result?: Result; message?: string }>({ status: "idle" });
  const [steps, setSteps] = useState<Step[]>([]);
  const [copied, setCopied] = useState(false);

  // A look already done for this person comes back by itself (no new provider or model calls).
  useEffect(() => {
    let live = true;
    fetch("/api/goose/research", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ runId, candidateRowId, peek: true }) })
      .then((res) => (res.status === 200 ? (res.json() as Promise<Result>) : null))
      .then((result) => live && result && setState((s) => (s.status === "idle" ? { status: "done", result } : s)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [runId, candidateRowId]);

  async function run() {
    setState({ status: "loading" });
    setSteps([]);
    try {
      const res = await fetch("/api/goose/research", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/x-ndjson" },
        body: JSON.stringify({ runId, candidateRowId, ...(goal ? { goal } : {}) }),
      });
      if (!res.ok || !res.body) {
        const json = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(json.message ?? "Research didn't work this time.");
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const msg = JSON.parse(line) as { type: "step"; step: Step } | { type: "result"; result: Result } | { type: "error"; message: string };
          if (msg.type === "step") setSteps((s) => [...s.filter((x) => x.id !== msg.step.id), msg.step]);
          else if (msg.type === "result") setState({ status: "done", result: msg.result });
          else throw new Error(msg.message);
        }
      }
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
      <div role="status" aria-live="polite" className="mt-3 space-y-1 text-xs">
        <p className="flex items-center gap-2 font-medium text-ui-ink">
          <span className="inline-block size-2 animate-pulse rounded-full bg-sunset-apricot" /> Goose is reading up on them…
        </p>
        <StepList steps={steps} />
      </div>
    );

  const r = state.result!;
  const demo = r.provider === "fixture";
  return (
    <div className="mt-3 space-y-2.5 border-t border-ui-muted/15 pt-3 text-xs">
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

      <Section title="Why they're on your list">
        <p>{r.why.explanation}</p>
        {r.why.evidence.length > 0 && (
          <ul className="mt-1 space-y-0.5 text-ui-muted">
            {r.why.evidence.map((e, i) => (
              <li key={i}><span className="font-medium text-ui-ink">{EVIDENCE_TEXT[e.sourceType] ?? e.sourceType}:</span> {e.excerpt}</li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`How ${r.route.via ?? "your friend"} helps`}>
        <p>{routeHelp(r.route, r.label, demo)}</p>
      </Section>

      <Section title="What Goose read">
        <p>
          {r.sources.length ? r.sources.map((s) => SOURCE_TEXT[s.kind]?.(s.count) ?? s.kind).join(", ") : "match evidence only"}
          {demo ? ". Public data here comes from the labeled demo network, not live Instagram." : r.provider === "hikerapi" ? ", live from Instagram via HikerAPI." : "."}
        </p>
        <p className="mt-0.5 text-ui-muted">
          {r.source === "claude" ? "Summarized by Claude." : "Simple summary from the evidence (no model answer)."}
          {r.cached ? " Saved from earlier, so this was instant." : " Only this summary is kept, for a few hours, so reopening is free."}
        </p>
        {r.steps.length > 0 && (
          <details className="mt-1">
            <summary className="cursor-pointer text-ui-muted">Steps</summary>
            <StepList steps={r.steps} />
          </details>
        )}
      </Section>
      {r.limitations.map((l) => (
        <p key={l} className="text-ui-muted">{l}</p>
      ))}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ui-muted">{title}</p>
      <div className="mt-0.5 leading-snug">{children}</div>
    </div>
  );
}

function StepList({ steps }: { steps: Step[] }) {
  return (
    <ul className="space-y-0.5 pl-1">
      {steps.map((s) => (
        <li key={s.id} className={`flex gap-1.5 ${s.status === "skipped" ? "text-ui-muted" : ""}`}>
          <span aria-hidden className="w-3 shrink-0 text-center">{s.status === "done" ? "✓" : s.status === "skipped" ? "–" : "…"}</span>
          {s.label}
        </li>
      ))}
    </ul>
  );
}
