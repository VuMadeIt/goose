"use client";
/**
 * Wajeeh's dev route (W1 + W2 milestone): composer → goose chat → discovery → release card →
 * release → goose departs → fixture recipient replies → goose returns → envelope → conversation.
 * Everything runs in the browser on fixtures, with the real RealBottleService and scene machine.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Bottle, Conversation, GooseEvent, Message } from "@/shared/contracts";
import { createFixtureWorld, FIXTURE_ACTORS, type ScenarioName } from "@/shared/fixtures";
import { createFixtureComposeAdapter } from "@/features/compose/dev/fixtureAdapter";
import { ensureDevDemoSession } from "@/features/world/devSession";
import { GooseWorld } from "@/features/world/GooseWorld";
import { SentPanel } from "@/features/world/SentPanel";
import { WorkspaceShell, type PanelId } from "@/features/world/WorkspaceShell";
import { AudioProvider } from "@/lib/audio/react";
import { EventLog } from "../_components/EventLog";

const REPLY_AFTER_MS = 4000;

/** Dev clock that can jump forward, so expiry can be demoed without waiting. */
function createDevClock() {
  let offset = 0;
  return { now: () => new Date(Date.now() + offset), advance: (ms: number) => void (offset += ms) };
}
const SCENARIOS: ScenarioName[] = ["sufficient", "partial", "empty", "provider_failure"];

export default function DevWorld() {
  const [scenario, setScenario] = useState<ScenarioName>("sufficient");
  // The islands view reads your friends from the server, so sign in as the demo user first.
  const [ready, setReady] = useState(false);
  useEffect(() => void ensureDevDemoSession({ force: true }).finally(() => setReady(true)), []);
  if (!ready) return <p className="text-sm text-ui-muted">Waking the goose…</p>;
  return (
    <AudioProvider>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          Scenario
          <select value={scenario} onChange={(e) => setScenario(e.target.value as ScenarioName)} className="rounded border border-ui-muted/30 bg-white px-2 py-1">
            {SCENARIOS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <span className="text-ui-muted">
          Try: “Everyone around me is chasing internships. I want to meet someone who just enjoys building weird things.” (empty scenario sends as the friendless demo user)
        </span>
      </div>
      <DevWorldScenario key={scenario} scenario={scenario} />
    </AudioProvider>
  );
}

function DevWorldScenario({ scenario }: { scenario: ScenarioName }) {
  const [clock] = useState(createDevClock);
  const actor = scenario === "empty" ? FIXTURE_ACTORS.loner : FIXTURE_ACTORS.sender;
  const fixture = useMemo(() => {
    const world = createFixtureWorld({ scenario, stepDelayMs: 450, now: clock.now });
    const { adapter, bottles } = createFixtureComposeAdapter(world, actor, { thinkMs: 600 });
    return { world, adapter, bottles };
  }, [scenario, actor, clock]);
  const { world, adapter, bottles } = fixture;

  const [events, setEvents] = useState<GooseEvent[]>([]);
  const [sent, setSent] = useState<Bottle[]>([]);
  const [panel, setPanel] = useState<PanelId>("home");
  const [openConv, setOpenConv] = useState<{ id: string; messages: Message[] } | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [read, setRead] = useState<string[]>([]);
  const [autoReply, setAutoReply] = useState(true);
  const autoReplyRef = useRef(autoReply);
  useEffect(() => {
    autoReplyRef.current = autoReply;
  }, [autoReply]);

  const refreshSent = useCallback(() => void bottles.listMine(actor).then(setSent), [bottles, actor]);

  // Event log + sent list follow the real stream.
  useEffect(
    () =>
      world.bus.subscribe(actor, {}, (e) => {
        setEvents((prev) => [...prev, e]);
        if (e.type.startsWith("bottle.")) refreshSent();
        if (e.type === "reply.received") void world.messaging.listConversations(actor).then(setConversations);
      }),
    [world, actor, refreshSent],
  );

  // Fixture recipients: reply to real in-app deliveries after a pause (labeled simulator).
  useEffect(
    () =>
      world.bus.subscribe(actor, { types: ["delivery.sent"] }, (e) => {
        if (e.type !== "delivery.sent" || e.payload.channel !== "in_app") return;
        setTimeout(() => {
          if (!autoReplyRef.current) return;
          const d = world.backend.deliveries.get(e.payload.deliveryId);
          if (!d?.recipientProfileId || d.status !== "sent") return;
          world.delivery
            .reply({ kind: "profile", profileId: d.recipientProfileId }, d.id, "Same here. I make tiny weird games nobody asked for.", crypto.randomUUID())
            .catch(() => {}); // expired or withdrawn: no reply, by design
        }, REPLY_AFTER_MS);
      }),
    [world, actor],
  );

  const onOpenConversation = useCallback(
    async (conversationId: string) => {
      setOpenConv({ id: conversationId, messages: await world.messaging.listMessages(actor, conversationId) });
      setRead((r) => (r.includes(conversationId) ? r : [...r, conversationId]));
      setPanel("inbox");
    },
    [world, actor],
  );
  const unread = conversations.filter((c) => !read.includes(c.id));

  const fastForward = async () => {
    clock.advance(3600_000);
    await bottles.expireDue();
    refreshSent();
  };

  const devTools = (
    <div className="flex items-center gap-2 rounded-full bg-white/75 px-3 py-1 text-xs text-ui-ink shadow-sm backdrop-blur-sm">
      <span className="rounded-full bg-lavender-haze/50 px-2 py-0.5">Fixture data</span>
      <label className="flex items-center gap-1">
        <input type="checkbox" checked={autoReply} onChange={(e) => setAutoReply(e.target.checked)} className="accent-deep-water" />
        auto-reply
      </label>
      <button type="button" onClick={fastForward} className="rounded-full px-2 py-0.5 hover:bg-white">
        +1h clock
      </button>
    </div>
  );

  return (
    <div className="h-[78dvh] overflow-hidden rounded-xl border border-ui-muted/20 [&>div]:h-full">
      <WorkspaceShell
        active={panel}
        onActiveChange={setPanel}
        attention={{ inbox: unread.length > 0 && panel !== "inbox" }}
        panels={{
          inbox: (
            <div className="space-y-3 text-sm">
              <p className="text-xs text-ui-muted">Fixture inbox. James&apos;s inbox (J2) replaces this panel.</p>
              {conversations.length === 0 && <p className="text-ui-muted">No replies yet. When Goose brings one back, it shows up here too.</p>}
              <ul className="space-y-1">
                {conversations.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => void onOpenConversation(c.id)} className={`w-full rounded-lg px-2 py-1.5 text-left hover:bg-white ${openConv?.id === c.id ? "bg-white" : ""}`}>
                      Reply to your bottle {!read.includes(c.id) && <span className="ml-1 text-xs text-goose-bill">new</span>}
                    </button>
                  </li>
                ))}
              </ul>
              {openConv?.messages.map((m) => (
                <p key={m.id} className={`rounded-2xl px-3 py-2 ${m.sender.id === (actor.kind === "profile" ? actor.profileId : "") ? "ml-8 bg-white" : "mr-8 bg-goose-cream"}`}>
                  {m.body}
                </p>
              ))}
            </div>
          ),
          network: <p className="text-sm text-ui-muted">Journey graph and friends (Lucas, L2) plug in here.</p>,
          sent: (
            <div className="space-y-4">
              <SentPanel bottles={sent} now={world.backend.now} onWithdraw={(id) => void bottles.withdraw(actor, id).then(refreshSent)} />
              <details>
                <summary className="cursor-pointer text-xs text-ui-muted">Event log</summary>
                <EventLog events={events} />
              </details>
            </div>
          ),
          me: <p className="text-sm text-ui-muted">Profile and settings (James, J1) plug in here.</p>,
        }}
      >
        <GooseWorld stream={world.bus} actor={actor} adapter={adapter} onOpenConversation={onOpenConversation} onReleased={refreshSent} readConversationIds={read} corner={devTools} />
      </WorkspaceShell>
    </div>
  );
}
