"use client";
/**
 * Dev-only inbox for /dev/world (W1): the people who replied, the goose message that started each
 * chat, and a real back-and-forth on the fixture messaging service. The fixture person answers
 * with labeled canned lines when auto-reply is on. The real inbox (J2, features/inbox) runs on `/`.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Actor, Conversation, Message, Participant } from "@/shared/contracts";
import { FIXTURE_PROFILES, type FixtureWorld } from "@/shared/fixtures";

/** Canned fixture replies, in order: the first answers the goose message, the rest keep the chat going. */
export const FIXTURE_REPLIES = [
  "Same here. I make tiny weird games nobody asked for.",
  "Ha, love that. How long have you been at it?",
  "Down to meet up. Coffee near campus this week?",
  "Sounds good. See you then!",
];

type Summary = Conversation & { lastMessage: Message | null };

const nameOf = (p: Participant) => (p.kind === "profile" ? (FIXTURE_PROFILES.find((x) => x.id === p.id)?.displayName ?? "Someone") : "A guest");
const actorOf = (p: Participant): Actor => (p.kind === "profile" ? { kind: "profile", profileId: p.id } : { kind: "guest", guestId: p.id });
const idOf = (a: Actor) => (a.kind === "profile" ? a.profileId : a.guestId);

function initials(name: string) {
  const t = name.split(/\s+/).filter(Boolean);
  return ((t[0]?.[0] ?? "?") + (t[1]?.[0] ?? "")).toUpperCase();
}

export function DevChat({
  world,
  actor,
  conversations,
  read,
  openId,
  onOpen,
  autoReply,
}: {
  world: FixtureWorld;
  actor: Actor;
  conversations: Summary[];
  read: string[];
  openId: string | null;
  onOpen: (id: string | null) => void;
  autoReply: boolean;
}) {
  const me = idOf(actor);
  const other = (c: Conversation) => (c.participantA.id === me ? c.participantB : c.participantA);
  const open = conversations.find((c) => c.id === openId) ?? null;

  if (!open) {
    return (
      <div className="space-y-3 text-sm">
        <p className="text-xs text-ui-muted">Fixture inbox · the real one (J2) is on the main screen.</p>
        {conversations.length === 0 && <p className="text-ui-muted">No replies yet. When Goose brings one back, it shows up here.</p>}
        <ul className="space-y-1.5">
          {conversations.map((c) => {
            const name = nameOf(other(c));
            const unread = !read.includes(c.id);
            return (
              <li key={c.id}>
                <button type="button" onClick={() => onOpen(c.id)} className="flex w-full items-center gap-3 rounded-2xl bg-white/60 px-3 py-2.5 text-left shadow-sm transition hover:bg-white">
                  <Avatar name={name} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-semibold">
                      {name}
                      {unread && <span className="rounded-full bg-goose-bill/90 px-1.5 text-[10px] font-medium text-white">new</span>}
                    </span>
                    <span className="block truncate text-xs text-ui-muted">{c.lastMessage?.body ?? "Replied to your goose"}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }
  return <Thread key={open.id} world={world} actor={actor} c={open} them={other(open)} autoReply={autoReply} onBack={() => onOpen(null)} />;
}

function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#ffd9b8] to-[#f2b99a] text-xs font-semibold text-ui-ink">
      {initials(name)}
    </span>
  );
}

function Thread({ world, actor, c, them, autoReply, onBack }: { world: FixtureWorld; actor: Actor; c: Conversation; them: Participant; autoReply: boolean; onBack: () => void }) {
  const me = idOf(actor);
  const name = nameOf(them);
  const bottle = world.backend.bottles.get(c.bottleId)?.body ?? null;
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(() => void world.messaging.listMessages(actor, c.id).then(setMessages), [world, actor, c.id]);
  useEffect(() => {
    load();
    return world.bus.subscribe(actor, { types: ["message.received"] }, (e) => {
      if (e.type === "message.received" && e.payload.conversationId === c.id) load();
    });
  }, [world, actor, c.id, load]);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, typing]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setDraft("");
    await world.messaging.send(actor, c.id, body, crypto.randomUUID());
    if (!autoReply) return;
    // Labeled fixture person answers with the next canned line (the dev toolbar says "Fixture data").
    const theirs = (await world.messaging.listMessages(actor, c.id)).filter((m) => m.sender.id === them.id).length;
    const line = FIXTURE_REPLIES[Math.min(theirs, FIXTURE_REPLIES.length - 1)]!;
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      void world.messaging.send(actorOf(them), c.id, line, crypto.randomUUID());
    }, 1800);
  }

  return (
    <div className="flex h-full min-h-0 flex-col text-sm">
      <div className="flex items-center gap-3 border-b border-ui-muted/15 pb-3">
        <button type="button" onClick={onBack} aria-label="Back to inbox" className="rounded-full px-2 py-1 text-ui-muted hover:bg-white hover:text-ui-ink">
          ←
        </button>
        <Avatar name={name} />
        <div className="min-w-0">
          <p className="font-semibold">{name}</p>
          <p className="text-xs text-ui-muted">Replied to your goose · private chat</p>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto py-3">
        {bottle && (
          <div className="mx-auto max-w-[90%] rounded-2xl border border-dashed border-[#e3c9ab] bg-[#fff8ee] px-3 py-2 text-center">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ui-muted">Your goose carried</p>
            <p className="mt-0.5 text-ui-ink">“{bottle}”</p>
          </div>
        )}
        {messages.map((m) => {
          const mine = m.sender.id === me;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <p className={`max-w-[80%] rounded-2xl px-3 py-2 ${mine ? "rounded-br-md bg-deep-water text-white" : "rounded-bl-md bg-white text-ui-ink shadow-sm"}`}>{m.body}</p>
            </div>
          );
        })}
        {typing && <p className="text-xs text-ui-muted">{name} is typing…</p>}
        <div ref={bottom} />
      </div>

      <form onSubmit={send} className="flex items-center gap-2 border-t border-ui-muted/15 pt-3">
        <label className="sr-only" htmlFor="dev-chat-input">
          Message {name}
        </label>
        <input
          id="dev-chat-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Message ${name}…`}
          maxLength={4000}
          className="min-w-0 flex-1 rounded-full border border-[#ead9c6] bg-white px-4 py-2 focus:border-deep-water/50 focus:outline-none"
        />
        <button type="submit" disabled={!draft.trim()} className="rounded-full bg-deep-water px-4 py-2 font-medium text-white disabled:opacity-40">
          Send
        </button>
      </form>
      <p className="pt-2 text-center text-[11px] text-ui-muted">Connect, block and report are in the real inbox on the main screen.</p>
    </div>
  );
}
