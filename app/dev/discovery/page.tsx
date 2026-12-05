"use client";
import { useState } from "react";
import type { DiscoveryResult } from "@/shared/contracts";
import { FIXTURE_ACTORS, SCENARIOS, type ScenarioName } from "@/shared/fixtures";
import { EventLog } from "../_components/EventLog";
import { useFixtureWorld } from "../_components/useFixtureWorld";

/** Lucas's dev route (L1/L2). Placeholder UI: replace with the real discovery panel and graph. */
export default function DevDiscovery() {
  const [scenario, setScenario] = useState<ScenarioName>("sufficient");
  const s = SCENARIOS[scenario];
  const actor = s.senderId === "demo_loner" ? FIXTURE_ACTORS.loner : FIXTURE_ACTORS.sender;
  const { world, events } = useFixtureWorld(scenario, actor);
  const [result, setResult] = useState<DiscoveryResult | null>(null);

  async function run() {
    setResult(null);
    const { runId } = await world.discovery.search(actor, s.input);
    const unsub = world.bus.subscribe(actor, { runId, types: ["discovery.completed"] }, async () => {
      unsub();
      setResult(await world.discovery.getResults(actor, runId));
    });
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="space-y-3">
        <label className="block text-sm">
          Scenario{" "}
          <select value={scenario} onChange={(e) => setScenario(e.target.value as ScenarioName)} className="rounded border px-2 py-1">
            {Object.keys(SCENARIOS).map((k) => <option key={k}>{k}</option>)}
          </select>
        </label>
        <p className="text-sm text-ui-muted">Goal: {s.input.goal}</p>
        <button onClick={run} className="rounded bg-deep-water px-3 py-1.5 text-sm text-white">Run discovery</button>
        {result && (
          <div className="space-y-2 text-sm">
            <p>Status: {result.status} · source: {result.source} · strong: {result.strongMatchCount} · fallback: {String(result.fallbackUsed)} · workers: {result.usage.workers}</p>
            <ul className="list-disc pl-5">
              {result.candidates.map((c) => <li key={c.candidateRowId}>{c.displayLabel} — {c.explanation} ({c.deliveryChannel})</li>)}
            </ul>
            {result.limitations.map((l) => <p key={l} className="text-ui-muted">{l}</p>)}
          </div>
        )}
      </section>
      <EventLog events={events} />
    </div>
  );
}
