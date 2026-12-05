"use client";
import { useState } from "react";
import { DEFAULT_EXPIRY_HOURS } from "@/shared/contracts";
import { FIXTURE_ACTORS } from "@/shared/fixtures";
import { EventLog } from "../_components/EventLog";
import { useFixtureWorld } from "../_components/useFixtureWorld";

/**
 * Wajeeh's dev route (W1/W2). Placeholder UI: replace with the lake scene.
 * Drives the full sender-side event sequence so the goose state machine can be built against it.
 */
export default function DevWorld() {
  const actor = FIXTURE_ACTORS.sender;
  const { world, events } = useFixtureWorld("sufficient", actor, 400);
  const [busy, setBusy] = useState(false);

  async function sendAndGetReply() {
    setBusy(true);
    const { runId } = await world.discovery.search(actor, world.scenario.input);
    await new Promise<void>((resolve) => {
      const unsub = world.bus.subscribe(actor, { runId, types: ["discovery.completed"] }, () => { unsub(); resolve(); });
    });
    const result = await world.discovery.getResults(actor, runId);
    const target = result.candidates.find((c) => c.deliveryChannel === "in_app")!;
    const { bottleId } = await world.bottles.release(actor, {
      draft: { body: "Everyone around me is chasing internships. Anyone just enjoy building weird things?", audienceDescription: world.scenario.input.audience.description, discoveryRunId: runId },
      selectedCandidateRowIds: [target.candidateRowId],
      expiresAt: new Date(Date.now() + DEFAULT_EXPIRY_HOURS * 3600_000).toISOString(),
      idempotencyKey: crypto.randomUUID(),
    });
    const delivery = [...world.backend.deliveries.values()].find((d) => d.bottleId === bottleId)!;
    const recipient = { kind: "profile" as const, profileId: delivery.recipientProfileId! };
    setTimeout(() => world.delivery.reply(recipient, delivery.id, "Same! I make tiny weird games.", crypto.randomUUID()).finally(() => setBusy(false)), 1500);
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="space-y-3 text-sm">
        <p>Runs discovery → release → (fake recipient replies after 1.5 s). Map these events to goose states: idle, listening, preparing, departing, away, returning, delivering, celebrating, expired.</p>
        <button disabled={busy} onClick={sendAndGetReply} className="rounded bg-deep-water px-3 py-1.5 text-white disabled:opacity-50">Send a bottle</button>
      </section>
      <EventLog events={events} />
    </div>
  );
}
