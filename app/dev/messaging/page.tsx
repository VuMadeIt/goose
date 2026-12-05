"use client";
import { useState } from "react";
import type { IssuedInvite } from "@/shared/contracts";
import { FIXTURE_ACTORS } from "@/shared/fixtures";
import { EventLog } from "../_components/EventLog";
import { useFixtureWorld } from "../_components/useFixtureWorld";

/**
 * James's dev route (J1/J2). Placeholder UI: replace with inbox, forward card, invite page and chat.
 * Walks the forwarding flow: sender releases → intermediary forwards → guest redeems and replies.
 */
export default function DevMessaging() {
  const sender = FIXTURE_ACTORS.sender;
  const { world, events } = useFixtureWorld("partial", sender, 0);
  const [step, setStep] = useState(0);
  const [token, setToken] = useState<string | null>(null);
  const [invite, setInvite] = useState<IssuedInvite | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const say = (s: string) => setLog((l) => [...l, s]);

  async function release() {
    const { runId } = await world.discovery.search(sender, world.scenario.input);
    const result = await world.discovery.getResults(sender, runId);
    await world.bottles.release(sender, {
      draft: { body: "Anyone into game design want to chat?", audienceDescription: "people into game design", discoveryRunId: runId },
      selectedCandidateRowIds: result.candidates.map((c) => c.candidateRowId),
      expiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
      idempotencyKey: crypto.randomUUID(),
    });
    const fr = [...world.backend.forwardRequests.values()][0];
    setToken(fr?.token ?? null);
    say(fr ? `Forward request created for ${fr.intermediaryProfileId}` : "No forward request (all in-app)");
    setStep(1);
  }
  async function forward() {
    const view = await world.delivery.getForwardRequest(FIXTURE_ACTORS.friendB, token!);
    const issued = await world.delivery.acceptForward(FIXTURE_ACTORS.friendB, token!, view.suggestions.map((s) => ({ candidateRowId: s.candidateRowId, confirmedKnown: true as const, label: s.label })));
    setInvite(issued[0]);
    say(`Friend B confirmed and got ${issued.length} invite link(s)`);
    setStep(2);
  }
  async function guestReply() {
    const t = invite!.url.split("/").pop()!;
    const view = await world.delivery.viewInvite(t);
    say(`Guest sees: "${view.messageBody}" via ${view.forwarderFirstName}`);
    const { deliveryId } = await world.delivery.redeemInvite(FIXTURE_ACTORS.guest, t);
    const { conversationId } = await world.delivery.reply(FIXTURE_ACTORS.guest, deliveryId, "Hi! I prototype odd game mechanics.", crypto.randomUUID());
    say(`Conversation ${conversationId} created`);
    setStep(3);
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="space-y-3 text-sm">
        <div className="flex gap-2">
          <button disabled={step !== 0} onClick={release} className="rounded bg-deep-water px-3 py-1.5 text-white disabled:opacity-40">1. Sender releases</button>
          <button disabled={step !== 1 || !token} onClick={forward} className="rounded bg-deep-water px-3 py-1.5 text-white disabled:opacity-40">2. Friend B forwards</button>
          <button disabled={step !== 2} onClick={guestReply} className="rounded bg-deep-water px-3 py-1.5 text-white disabled:opacity-40">3. Guest replies</button>
        </div>
        {invite && <pre className="whitespace-pre-wrap rounded border p-3 text-xs">{invite.inviteText}</pre>}
        <ul className="list-disc pl-5">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>
      </section>
      <EventLog events={events} />
    </div>
  );
}
