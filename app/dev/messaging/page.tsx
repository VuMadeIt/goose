"use client";
import { useEffect, useState } from "react";
import type { GooseEvent } from "@/shared/contracts";
import { api, ApiError, getSession, type SessionInfo } from "@/features/onboarding/api";
import { ProfileForm } from "@/features/onboarding/ProfileForm";
import { FriendsPanel } from "@/features/friends/FriendsPanel";
import { Inbox } from "@/features/inbox/Inbox";
import { RouteStatusList } from "@/features/inbox/RouteStatusList";
import { useGooseEvents } from "@/features/inbox/useGooseEvents";
import type { RouteStatus } from "@/server/delivery/service";
import { EventLog } from "../_components/EventLog";

/**
 * James's dev route (J1/J2): the real delivery, forwarding, invite and messaging services
 * on in-memory storage seeded with the synthetic fixture graph. Dev only (404 in production).
 *
 * Walkthrough: act as Sender → release → act as Friend B → pass it on → open the invite in a
 * private window as a guest → reply → act as Sender → the conversation is in the inbox.
 */
const IDENTITIES = [
  { id: "demo_sender", label: "Sender" },
  { id: "demo_friend_b", label: "Friend B (intermediary)" },
  { id: "demo_friend_a", label: "Friend A" },
  { id: "demo_target_2", label: "Target 2 (in-app)" },
  { id: null, label: "No identity (guest)" },
] as const;

export default function DevMessaging() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [tick, setTick] = useState(0);
  const [bottleId, setBottleId] = useState<string | null>(() => (typeof window === "undefined" ? null : localStorage.getItem("goose-dev-bottle")));
  const [routes, setRoutes] = useState<RouteStatus[]>([]);
  const [events, setEvents] = useState<GooseEvent[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [expiry, setExpiry] = useState(1440);
  const refresh = () => setTick((t) => t + 1);

  useEffect(() => {
    let live = true;
    getSession().then((s) => live && setSession(s)).catch(() => live && setSession(null));
    return () => {
      live = false;
    };
  }, [tick]);

  const isSender = session?.actor?.kind === "profile" && session.actor.profileId === "demo_sender";
  useEffect(() => {
    if (!isSender || !bottleId) return;
    let live = true;
    api<{ routes: RouteStatus[] }>(`/api/deliveries?bottleId=${bottleId}`).then((r) => live && setRoutes(r.routes)).catch(() => live && setRoutes([]));
    return () => {
      live = false;
    };
  }, [isSender, bottleId, tick, events.length]);

  useGooseEvents((e) => e && setEvents((xs) => (xs.some((x) => x.id === e.id) ? xs : [...xs, e])), { enabled: !!session?.actor, identity: session?.actor ? JSON.stringify(session.actor) : null });

  async function actAs(profileId: string | null) {
    await api("/api/auth/signout", { body: {} });
    if (profileId) await api("/api/auth/dev-login", { body: { profileId } });
    setEvents([]);
    setNote(null);
    setRoutes([]);
    refresh();
  }

  async function release() {
    setNote(null);
    try {
      const r = await api<{ bottleId: string; deliveries: Array<{ channel: string; status: string }> }>("/api/deliveries/dev/seed", { body: { scenario: "partial", expiresInMinutes: expiry } });
      setBottleId(r.bottleId);
      localStorage.setItem("goose-dev-bottle", r.bottleId);
      setNote(`Released a fixture bottle: ${r.deliveries.map((d) => `${d.channel} → ${d.status}`).join(", ")}. Now act as Friend B to pass it on.`);
      refresh();
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : "Release failed");
    }
  }

  async function withdraw() {
    if (!bottleId) return;
    await api("/api/deliveries/dev/withdraw", { body: { bottleId } });
    setNote("Withdrawn: open forward requests and unredeemed links are revoked. Existing chats stay.");
    refresh();
  }

  const current = session?.actor?.kind === "profile" ? session.actor.profileId : session?.actor ? "guest" : null;
  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-sunset-apricot/25 px-3 py-2 text-xs">
        Fixture data: synthetic <code>demo_*</code> people, in-memory storage, never contacted. Restarting the dev server clears everything.
      </p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">Act as:</span>
        {IDENTITIES.map((i) => (
          <button key={i.label} onClick={() => actAs(i.id)} aria-pressed={current === i.id || (i.id === null && (current === "guest" || current === null))} className={`rounded-full border px-3 py-1 ${current === i.id || (i.id === null && (current === "guest" || current === null)) ? "border-deep-water bg-deep-water text-white" : "border-ui-muted/30"}`}>{i.label}</button>
        ))}
        <span className="text-xs text-ui-muted">Now: {session?.profile?.displayName ?? (session?.actor?.kind === "guest" ? "verified guest" : "nobody")}</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1fr_minmax(0,0.9fr)]">
        <section className="min-w-0 space-y-3 rounded-xl border border-ui-muted/15 bg-white/60 p-4">
          <h2 className="font-semibold">Sender</h2>
          {isSender ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <label className="flex items-center gap-1">Expires in
                  <select value={expiry} onChange={(e) => setExpiry(Number(e.target.value))} className="rounded border border-ui-muted/30 bg-white px-1 py-0.5">
                    <option value={1440}>24 hours</option>
                    <option value={2}>2 minutes</option>
                  </select>
                </label>
                <button onClick={release} className="rounded bg-deep-water px-3 py-1.5 text-white">Release fixture bottle</button>
                {bottleId && <button onClick={withdraw} className="rounded border border-ui-muted/30 px-3 py-1.5">Withdraw</button>}
              </div>
              {bottleId && <><h3 className="text-sm font-medium">Where your goose went</h3><RouteStatusList routes={routes} /></>}
            </>
          ) : (
            <p className="text-sm text-ui-muted">Act as Sender to release a bottle and watch its routes.</p>
          )}
          {note && <p role="status" className="text-sm text-ui-muted">{note}</p>}
          <p className="text-xs text-ui-muted">To be the guest recipient, open the invite link in a private window, or switch to &ldquo;No identity&rdquo; here and open it in a new tab.</p>
        </section>

        <section className="min-w-0 space-y-3 rounded-xl border border-ui-muted/15 bg-white/60 p-4">
          <h2 className="font-semibold">Inbox</h2>
          {session?.actor ? <Inbox key={`${current}-${tick}`} session={session} /> : <p className="text-sm text-ui-muted">Pick an identity, or verify as a guest on an invite page.</p>}
        </section>

        <section className="min-w-0 space-y-4">
          {session?.actor?.kind === "profile" && (
            <div className="rounded-xl border border-ui-muted/15 bg-white/60 p-4">
              <h2 className="mb-2 font-semibold">Friends</h2>
              <FriendsPanel key={current} refreshKey={events.filter((e) => e.type.startsWith("friendship")).length} />
            </div>
          )}
          {session?.profile && (
            <details className="rounded-xl border border-ui-muted/15 bg-white/60 p-4">
              <summary className="cursor-pointer font-semibold">Profile</summary>
              <div className="mt-3"><ProfileForm key={session.profile.id} initial={session.profile} /></div>
            </details>
          )}
          <div>
            <h2 className="mb-2 text-sm font-semibold">Live events for this identity</h2>
            <EventLog events={events} />
          </div>
        </section>
      </div>
    </div>
  );
}
