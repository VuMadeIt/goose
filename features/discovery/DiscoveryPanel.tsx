"use client";

import { useState } from "react";
import { SCENARIOS } from "@/shared/fixtures";
import { DESIGNS } from "./designs";
import { Results } from "./Results";
import { useDiscoveryRun } from "./useDiscoveryRun";

const DEFAULT_GOAL = { text: "someone who just enjoys building weird things, games or side projects", tags: "indie games, game design, weird projects" };

/** Labeled fixture worlds. "extended" links the sender to a demo Instagram network, so research runs 3 islands. */
const SETS = [
  { id: "extended", label: "Linked Instagram (research across 3 circles)", world: "extended", as: "demo_sender", goal: DEFAULT_GOAL },
  ...(["partial", "sufficient", "empty"] as const).map((id) => ({
    id,
    label: { partial: "Few local matches (research fills the rest)", sufficient: "3 local matches (no research)", empty: "No friends yet" }[id],
    world: "shared",
    as: SCENARIOS[id].senderId,
    goal: { text: SCENARIOS[id].input.goal, tags: SCENARIOS[id].input.audience.tags.join(", ") },
  })),
];

export function DiscoveryPanel({ initialDesign = "islands" }: { initialDesign?: string }) {
  const { view, error, start, cancel } = useDiscoveryRun();
  const [design, setDesign] = useState(initialDesign);
  const [text, setText] = useState(DEFAULT_GOAL.text);
  const [tags, setTags] = useState(DEFAULT_GOAL.tags);
  const [set, setSet] = useState("extended");
  const chosen = SETS.find((s) => s.id === set) ?? SETS[0]!;
  const running = view.phase === "local" || view.phase === "researching";
  const Design = (DESIGNS.find((d) => d.id === design) ?? DESIGNS[0]).Component;

  return (
    <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const tagList = tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 12);
          void start({ goal: text, audience: { description: text, tags: tagList, intent: "meet", directFriendsOnly: false } }, chosen.world, chosen.as);
        }}
      >
        <label className="block text-sm text-ui-muted">
          Who are you looking for?
          <textarea className="mt-1 w-full rounded-lg bg-ui-background p-2 text-ui-ink" rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} required />
        </label>
        <label className="block text-sm text-ui-muted">
          Interests (comma separated)
          <input className="mt-1 w-full rounded-lg bg-ui-background p-2 text-ui-ink" value={tags} onChange={(e) => setTags(e.target.value)} />
        </label>
        <label className="block text-sm text-ui-muted">
          Fixture graph (demo data)
          <select className="mt-1 w-full rounded-lg bg-ui-background p-2 text-ui-ink" value={set} onChange={(e) => {
              const next = SETS.find((s) => s.id === e.target.value) ?? SETS[0]!;
              setSet(next.id);
              setText(next.goal.text);
              setTags(next.goal.tags);
            }}>
            {SETS.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <button type="submit" disabled={running} className="rounded-full bg-deep-water px-4 py-2 text-ui-background disabled:opacity-50">
            {running ? "Searching…" : "Ask the goose"}
          </button>
          {running && (
            <button type="button" onClick={() => void cancel()} className="rounded-full px-4 py-2 text-ui-ink ring-1 ring-ui-ink/20">Stop</button>
          )}
        </div>
        {error && <p role="alert" className="text-sm text-dusty-rose">{error}</p>}
        {view.result && <Results result={view.result} />}
      </form>
      <div className="space-y-3">
        <div role="tablist" aria-label="Design options" className="flex flex-wrap gap-1">
          {DESIGNS.map((d, i) => (
            <button key={d.id} role="tab" aria-selected={design === d.id} onClick={() => setDesign(d.id)} className={`rounded-full px-3 py-1 text-sm ${design === d.id ? "bg-ui-ink text-ui-background" : "text-ui-muted hover:bg-ui-ink/5"}`}>
              {String.fromCharCode(65 + i)}. {d.name}
            </button>
          ))}
        </div>
        <Design view={view} />
      </div>
    </div>
  );
}
