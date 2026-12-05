"use client";
/**
 * "Research this match" on a found island: a deeper look at one shortlisted person, on request.
 * Progress lines are the server's real steps as they run (streamed), never a timed animation.
 */
import { useEffect, useRef, useState } from "react";

type Step = { id: string; label: string; status: "started" | "done" | "skipped" };
export type ResearchAccount = { platform: string; handle: string; url: string; bio: string | null };
export type Result = {
  label: string;
  summary: string;
  commonGround: string[];
  opener: string;
  sources: Array<{ kind: string; count: number }>;
  limitations: string[];
  source: "claude" | "fallback";
  provider: "hikerapi" | "captapi" | "fixture" | "export" | null;
  why: { explanation: string; evidence: Array<{ sourceType: string; excerpt: string }> };
  route: { via: string | null; channel: "in_app" | "forwarded"; edgeKind: "friendship" | "observed_mutual" | null; verified: boolean };
  steps: Step[];
  /** Their other public accounts (CaptAPI trial); missing on older saved looks. */
  accounts?: ResearchAccount[];
  cached?: boolean;
};

const PLATFORM_NAME: Record<string, string> = {
  instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", x: "X", linkedin: "LinkedIn",
  threads: "Threads", bluesky: "Bluesky", facebook: "Facebook", github: "GitHub",
};
export const platformName = (p: string) => PLATFORM_NAME[p] ?? p;

/** "Also on": the other public accounts they link from their own bio, as links. */
export function AccountList({ accounts }: { accounts: ResearchAccount[] }) {
  if (accounts.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="text-[11px] uppercase tracking-wide text-ui-muted">Also on</p>
      <ul className="mt-1 space-y-1.5">
        {accounts.map((a) => (
          <li key={a.url} className="paper-flat rounded-xl px-2.5 py-1.5">
            <a href={a.url} target="_blank" rel="noopener noreferrer nofollow" className="text-sm font-semibold text-ui-ink underline decoration-ui-muted/40 underline-offset-2 hover:decoration-ui-ink">
              {platformName(a.platform)} · @{a.handle}
            </a>
            {a.bio && <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ui-muted">{a.bio}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

const SOURCE_TEXT: Record<string, (n: number) => string> = {
  shortlist_evidence: (n) => `${n} piece${n === 1 ? "" : "s"} of match evidence`,
  goose_profile: () => "their Goose profile",
  public_bio: () => "their public Instagram bio",
  recent_posts: (n) => `${n} recent public post${n === 1 ? "" : "s"}`,
  linked_page: () => "the page they link to",
  other_accounts: (n) => `${n === 1 ? "another public account" : `${n} other public accounts`} they link to`,
};


/** A small painted-style mark per reason, picked by keyword (text glyphs, never emoji). */
const REASON_ICONS: Array<[RegExp, string]> = [
  [/music|song|band|guitar|piano|sing|jazz/, "♪"],
  [/film|photo|video|content|youtube|tiktok|vlog/, "❀"],
  [/art|draw|paint|design|illustrat|writ|poe/, "✎"],
  [/book|read/, "❧"],
  [/sport|ball|run|climb|hik|gym|fitness|soccer|tennis/, "✦"],
  [/code|software|hack|build|startup|founder|tinker|project/, "✧"],
  [/club|community|friend|follow|connected|mutual/, "☘"],
];
const reasonIcon = (t: string) => `${REASON_ICONS.find(([re]) => re.test(t.toLowerCase()))?.[1] ?? "✿"}\uFE0E`;

/** Short reasons this person was found, each with its own small mark. */
export function ReasonList({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="mt-2 space-y-1 text-sm">
      {items.map((t) => (
        <li key={t} className="flex gap-2">
          <span aria-hidden className="w-4 shrink-0 text-center text-moss-accent">{reasonIcon(t)}</span>
          {t}
        </li>
      ))}
    </ul>
  );
}

/** How the friend on this route gets the message to them. */
export function routeHelp(r: Result["route"], label: string, demo: boolean): string {
  const via = r.via ?? "A friend";
  if (r.channel === "in_app") return `${via} is friends with ${label} on Goose, so your goose lands straight in their Goose inbox, with a note that it came through ${via}.`;
  if (r.edgeKind === "observed_mutual")
    return `${via} and ${label} follow each other on Instagram${demo ? " (demo data)" : ""}. That isn't confirmed, so Goose asks ${via} first: they pass your message on only if they really know them.`;
  return `Goose asks ${via} to pass your message on. They confirm they know ${label} first.`;
}

/** `onUseOpener` puts the opener into the draft (only while the message can still be edited); without it the opener is hidden. */
export function MatchResearchPanel({ runId, candidateRowId, goal, reasons = [], onUseOpener, onResult }: { runId: string; candidateRowId: string; goal: string | null; reasons?: string[]; onUseOpener?: (text: string) => void; onResult?: (r: Result) => void }) {
  const [state, setState] = useState<{ status: "idle" | "loading" | "done" | "error"; result?: Result; message?: string }>({ status: "idle" });
  const [steps, setSteps] = useState<Step[]>([]);
  const [used, setUsed] = useState(false);
  const onResultRef = useRef(onResult);
  useEffect(() => {
    onResultRef.current = onResult;
  });

  // A look already done for this person comes back by itself (no new provider or model calls).
  useEffect(() => {
    let live = true;
    fetch("/api/goose/research", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ runId, candidateRowId, peek: true }) })
      .then((res) => (res.status === 200 ? (res.json() as Promise<Result>) : null))
      .then((result) => {
        if (!live || !result) return;
        setState((s) => (s.status === "idle" ? { status: "done", result } : s));
        onResultRef.current?.(result);
      })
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
          else if (msg.type === "result") {
            setState({ status: "done", result: msg.result });
            onResult?.(msg.result);
          }
          else throw new Error(msg.message);
        }
      }
    } catch (e) {
      setState({ status: "error", message: e instanceof Error ? e.message : "Research didn't work this time." });
    }
  }

  if (state.status === "idle" || state.status === "error")
    return (
      <div>
        <ReasonList items={reasons} />
        <button type="button" onClick={run} className="mt-3 paper-btn paper-btn-teal w-full px-3 py-1.5 text-sm">
          Research this match
        </button>
        {state.message && <p role="alert" className="mt-1.5 text-xs text-ui-ink">{state.message}</p>}
      </div>
    );

  if (state.status === "loading")
    return (
      <div role="status" aria-live="polite" className="space-y-1 text-xs">
        <ReasonList items={reasons} />
        <p className="mt-3 flex items-center gap-2 font-medium text-ui-ink">
          <span className="inline-block size-2 animate-pulse rounded-full bg-sunset-apricot" /> Goose is reading up on them…
        </p>
        <StepList steps={steps} />
      </div>
    );

  const r = state.result!;
  const demo = r.provider === "fixture";
  return (
    <div className="text-xs">
      <ReasonList items={r.commonGround.length ? r.commonGround : reasons} />
      <AccountList accounts={r.accounts ?? []} />
      {onUseOpener && (
        <div className="mt-3 paper-flat rounded-xl p-2.5">
          <p className="text-sm leading-snug">{r.opener}</p>
          <button
            type="button"
            onClick={() => {
              onUseOpener(r.opener);
              setUsed(true);
            }}
            className="mt-1.5 paper-btn paper-btn-teal px-2.5 py-0.5 text-[11px]"
          >
            {used ? "In your message" : "Use as my message"}
          </button>
        </div>
      )}
      <details className="mt-2 text-ui-muted">
        <summary className="cursor-pointer select-none py-0.5 hover:text-ui-ink">How Goose found them</summary>
        <div className="mt-1 space-y-1.5 leading-snug">
          <p>{routeHelp(r.route, r.label, demo)}</p>
          <p>
            Read {r.sources.length ? r.sources.map((s) => SOURCE_TEXT[s.kind]?.(s.count) ?? s.kind).join(", ") : "match evidence only"}
            {demo ? " (labeled demo network, not live Instagram)." : r.provider === "hikerapi" ? ", live from Instagram via HikerAPI." : r.provider === "captapi" ? ", live via CaptAPI." : "."}
            {r.source === "claude" ? " Summarized by Claude." : ""}
          </p>
          {r.limitations.map((l) => (
            <p key={l}>{l}</p>
          ))}
          {r.steps.length > 0 && <StepList steps={r.steps} />}
        </div>
      </details>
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
