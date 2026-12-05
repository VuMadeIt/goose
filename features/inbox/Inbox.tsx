"use client";
import { useEffect, useState } from "react";
import type { ForwardRequestView } from "@/shared/contracts";
import { api, ApiError, type SessionInfo } from "@/features/onboarding/api";
import { ForwardCard } from "@/features/invite/ForwardCard";
import type { ConversationSummary } from "@/server/messaging/service";
import type { IncomingLetter } from "@/server/delivery/service";
import { Conversation } from "./Conversation";
import { useGooseEvents } from "./useGooseEvents";

/**
 * Inbox panel (J2): forward requests to act on, letters waiting for a reply, and conversations.
 * Works with animation disabled; this is the accessible equivalent of the goose's envelope.
 */
export function Inbox({ session, onArrival }: { session: SessionInfo; onArrival?: (conversationId: string) => void }) {
  const [forwards, setForwards] = useState<ForwardRequestView[]>([]);
  // Cards the intermediary just acted on stay visible (with their invite links) until dismissed.
  const [pinned, setPinned] = useState<Record<string, ForwardRequestView>>({});
  const [letters, setLetters] = useState<IncomingLetter[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [tick, setTick] = useState(0);
  const load = () => setTick((t) => t + 1);
  const isProfile = session.actor?.kind === "profile";
  useEffect(() => {
    let live = true;
    Promise.all([
      isProfile ? api<{ requests: ForwardRequestView[] }>("/api/forward") : Promise.resolve({ requests: [] as ForwardRequestView[] }),
      api<{ letters: IncomingLetter[] }>("/api/deliveries"),
      api<{ conversations: ConversationSummary[] }>("/api/conversations"),
    ])
      .then(([f, l, c]) => {
        if (!live) return;
        setForwards(f.requests);
        setLetters(l.letters);
        setConversations(c.conversations);
        setError(null);
      })
      .catch((e) => live && setError(e instanceof ApiError ? e.message : "Couldn't load your inbox"));
    return () => {
      live = false;
    };
  }, [isProfile, tick]);
  const mode = useGooseEvents((e) => {
    if (e?.type === "reply.received") onArrival?.(e.payload.conversationId);
    load();
  });

  const current = conversations?.find((c) => c.id === open);
  if (current) {
    return (
      <Conversation
        key={current.id} conversationId={current.id} title={current.title} otherProfileId={current.otherProfileId}
        canConnect={session.actor?.kind === "profile" && !current.connected} closed={current.closed} bottleBody={current.bottleBody} onBack={() => { setOpen(null); load(); }}
      />
    );
  }

  const shownForwards = [...Object.values(pinned), ...forwards.filter((f) => !pinned[f.request.id])];
  const first = session.profile?.displayName.split(/\s+/)[0] ?? "a friend";
  return (
    <div className="space-y-5 text-sm">
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {shownForwards.length > 0 && (
        <section aria-label="Requests to pass on" className="space-y-2">
          {shownForwards.map((v) => (
            <ForwardCard
              key={v.request.id} view={v} fref={{ id: v.request.id }} forwarderFirstName={first}
              onActed={() => { setPinned((p) => ({ ...p, [v.request.id]: v })); load(); }}
              onDismiss={() => setPinned((p) => Object.fromEntries(Object.entries(p).filter(([id]) => id !== v.request.id)))}
            />
          ))}
        </section>
      )}
      {letters.length > 0 && (
        <section aria-label="Letters" className="space-y-2">
          <h3 className="font-semibold">A goose brought you something</h3>
          {letters.map((l) => <Letter key={l.deliveryId} letter={l} onDone={(cid) => { load(); if (cid) setOpen(cid); }} />)}
        </section>
      )}
      <section aria-label="Conversations" className="space-y-1">
        <h3 className="font-semibold">Conversations</h3>
        {!conversations && <p className="text-ui-muted">Loading…</p>}
        {conversations?.length === 0 && <p className="text-ui-muted">No conversations yet. When someone replies to your goose, it shows up here.</p>}
        <ul className="divide-y divide-ui-muted/10">
          {conversations?.map((c) => (
            <li key={c.id}>
              <button onClick={() => setOpen(c.id)} className="flex w-full items-start gap-2 py-2 text-left hover:bg-goose-cream/50">
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${c.unread ? "font-semibold" : ""}`}>{c.title}</span>
                  <span className="block truncate text-xs text-ui-muted">{c.lastMessage?.body ?? ""}</span>
                  {c.bottleBody && <span className="block truncate text-[11px] italic text-ui-muted/80">From your goose: “{c.bottleBody}”</span>}
                </span>
                {c.unread > 0 && <span className="rounded-full bg-goose-bill px-1.5 text-xs text-white" aria-label={`${c.unread} unread`}>{c.unread}</span>}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-[11px] text-ui-muted/70">{mode === "live" ? "Live" : mode === "polling" ? "Checking every few seconds" : "Connecting…"}</p>
    </div>
  );
}

function Letter({ letter, onDone }: { letter: IncomingLetter; onDone: (conversationId?: string) => void }) {
  const [text, setText] = useState("");
  const [nonce] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  async function reply(e: React.FormEvent) {
    e.preventDefault();
    try {
      const r = await api<{ conversationId: string }>(`/api/deliveries/${letter.deliveryId}/reply`, { body: { text, clientNonce: nonce } });
      onDone(r.conversationId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't send");
    }
  }
  async function pass() {
    await api(`/api/deliveries/${letter.deliveryId}/pass`, { body: {} }).catch(() => {});
    onDone();
  }
  return (
    <div className="space-y-2 rounded-xl bg-goose-cream/80 p-3">
      {letter.viaFirstName && <p className="text-xs font-medium text-moss-accent">Reached you through {letter.viaFirstName}</p>}
      <p className="whitespace-pre-wrap">{letter.messageBody}</p>
      <form onSubmit={reply} className="flex gap-2">
        <label className="sr-only" htmlFor={`reply-${letter.deliveryId}`}>Reply</label>
        <input id={`reply-${letter.deliveryId}`} value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply privately" className="min-w-0 flex-1 rounded border border-ui-muted/30 bg-white px-2 py-1.5" />
        <button disabled={!text.trim()} className="rounded bg-deep-water px-3 py-1.5 text-white disabled:opacity-40">Reply</button>
        <button type="button" onClick={pass} className="text-xs text-ui-muted underline">Pass</button>
      </form>
      {error && <p role="alert" className="text-xs text-red-800">{error}</p>}
    </div>
  );
}
