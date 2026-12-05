"use client";

import { useState } from "react";
import type { MatchResearchResult, ResearchStep } from "@/server/goose-chat/match-research";
import { AccountList } from "@/features/world/islands/MatchResearchPanel";

type Done = { result: MatchResearchResult; credits: number; calls: string[]; ms: number };

export function ResearchTester() {
  const [handle, setHandle] = useState("mkbhd");
  const [goal, setGoal] = useState("someone who makes tech videos to collab with");
  const [steps, setSteps] = useState<ResearchStep[]>([]);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setSteps([]);
    setDone(null);
    setError(null);
    try {
      const res = await fetch("/api/dev/research", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle, goal }) });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? `HTTP ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done: end } = await reader.read();
        if (end) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines.filter(Boolean)) {
          const msg = JSON.parse(line);
          if (msg.type === "step") setSteps((s) => [...s.filter((x) => x.id !== msg.step.id), msg.step]);
          else if (msg.type === "result") setDone(msg);
          else if (msg.type === "error") setError(msg.message);
        }
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const r = done?.result;
  return (
    <div className="space-y-5">
      <form onSubmit={run} className="space-y-2">
        <label className="block text-sm">
          Public Instagram handle
          <input value={handle} onChange={(e) => setHandle(e.target.value)} className="mt-1 block w-full rounded border border-ui-muted/40 px-2 py-1" />
        </label>
        <label className="block text-sm">
          What you&apos;re looking for (optional)
          <input value={goal} onChange={(e) => setGoal(e.target.value)} className="mt-1 block w-full rounded border border-ui-muted/40 px-2 py-1" />
        </label>
        <button disabled={busy || !handle.trim()} className="rounded bg-water-teal px-3 py-1.5 text-sm text-white disabled:opacity-50">
          {busy ? "Researching…" : "Research"}
        </button>
      </form>

      {steps.length > 0 && (
        <ol className="space-y-1 text-sm" aria-label="Steps">
          {steps.map((s) => (
            <li key={s.id}>
              <span className="inline-block w-5">{s.status === "done" ? "✓" : s.status === "skipped" ? "–" : "…"}</span>
              {s.label}
            </li>
          ))}
        </ol>
      )}

      {error && <p className="text-sm text-red-700">Error: {error}</p>}

      {r && done && (
        <div className="space-y-3 rounded border border-ui-muted/30 p-4 text-sm">
          <p><strong>Summary:</strong> {r.summary}</p>
          <div>
            <strong>Common ground:</strong>
            <ul className="ml-5 list-disc">{r.commonGround.map((c) => <li key={c}>{c}</li>)}</ul>
          </div>
          <p><strong>Opener:</strong> {r.opener}</p>
          <AccountList accounts={r.accounts} />
          <p className="text-ui-muted">
            Sources: {r.sources.map((s) => `${s.kind} (${s.count})`).join(", ") || "none"} · written by {r.source === "claude" ? "Claude" : "the fallback (no model)"}
          </p>
          {r.limitations.length > 0 && <p className="text-ui-muted">Limitations: {r.limitations.join(" ")}</p>}
          <p className="text-ui-muted">
            {done.credits} CaptAPI credits · {(done.ms / 1000).toFixed(1)} s · {done.calls.join(", ")}
          </p>
        </div>
      )}
    </div>
  );
}
