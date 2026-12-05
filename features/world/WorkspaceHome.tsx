"use client";
/**
 * The real app at `/`: J1 account gate → workspace shell with the lake (W1/W2), J2 inbox and chat,
 * J1 friends and profile. Everything goes over HTTP to the real routes; nothing here is a fixture.
 * In dev the backend runs on in-memory storage and labeled fixture discovery (see server/bottles/runtime.ts).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Bottle } from "@/shared/contracts";
import { createHttpComposeAdapter } from "@/features/compose/adapter";
import { FriendsPanel } from "@/features/friends/FriendsPanel";
import { Inbox } from "@/features/inbox/Inbox";
import { useGooseEvents } from "@/features/inbox/useGooseEvents";
import { AccountGate } from "@/features/onboarding/AccountGate";
import { api, type SessionInfo } from "@/features/onboarding/api";
import { ProfileForm } from "@/features/onboarding/ProfileForm";
import { AudioProvider } from "@/lib/audio/react";
import { ensureDevDemoSession } from "./devSession";
import { GooseWorld } from "./GooseWorld";
import { SentPanel } from "./SentPanel";
import { createSseEventStream } from "./sseEventStream";
import { WorkspaceShell, type PanelId } from "./WorkspaceShell";

/** Dev-only identities from the labeled fixture graph, so two browsers can play sender and recipient. */
const DEV_IDENTITIES = [
  { id: "demo_sender", label: "Wajeeh A (sender)" },
  { id: "demo_target_3", label: "Omar K" },
  { id: "demo_target_2", label: "Priya S" },
  { id: "demo_friend_b", label: "Jay Chopra (friend)" },
  { id: "demo_friend_c", label: "Maya L (friend)" },
  { id: "demo_friend_d", label: "Daniel O (friend)" },
  { id: "demo_friend_e", label: "Sofia R (friend)" },
  { id: "demo_p_aisha", label: "Aisha B" },
  { id: "demo_p_marcus", label: "Marcus J" },
  { id: "demo_p_ethan", label: "Ethan W" },
];

export function WorkspaceHome() {
  const [backend, setBackend] = useState<"checking" | "ok" | "down">("checking");
  useEffect(() => {
    ensureDevDemoSession()
      .then(() => fetch("/api/auth/session", { cache: "no-store" }))
      .then((r) => setBackend(r.ok ? "ok" : "down"))
      .catch(() => setBackend("down"));
  }, []);

  if (backend === "checking") return <Centered><p className="text-sm text-ui-muted">Waking the goose…</p></Centered>;
  if (backend === "down")
    return (
      <Centered>
        <h1 className="text-2xl font-semibold tracking-tight">Goose</h1>
        <p className="mt-2 text-sm text-ui-muted">Good people are closer than you think.</p>
        <p className="mt-4 text-sm">Goose isn&apos;t connected to its database yet. Check back soon.</p>
      </Centered>
    );

  return (
    <AudioProvider>
      <Centered>
        <AccountGate reason="Sign in to talk to Goose.">{(s) => <FullScreen><Workspace session={s} /></FullScreen>}</AccountGate>
      </Centered>
    </AudioProvider>
  );
}

/** Escapes the centered sign-in column once signed in. */
function FullScreen({ children }: { children: React.ReactNode }) {
  return <div className="fixed inset-0 z-0">{children}</div>;
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6">{children}</main>;
}

function Workspace({ session }: { session: SessionInfo }) {
  const actor = session.actor as { kind: "profile"; profileId: string };
  // Real discovery (L1 local search, L2 swarm fallback) in dev and production alike.
  const adapter = useMemo(() => createHttpComposeAdapter({ discovery: "api" }), []);
  const stream = useMemo(() => createSseEventStream(), []);
  const [panel, setPanel] = useState<PanelId>("home");
  const [sent, setSent] = useState<Bottle[]>([]);
  const [newReply, setNewReply] = useState(false);
  const [friendsKey, setFriendsKey] = useState(0);

  const refreshSent = useCallback(() => {
    api<{ bottles: Bottle[] }>("/api/bottles").then((r) => setSent(r.bottles)).catch(() => {});
  }, []);
  useEffect(refreshSent, [refreshSent]);

  // Keep the side panels fresh from the same scoped stream the goose uses.
  useGooseEvents((e) => {
    if (!e || e.type.startsWith("bottle.")) refreshSent();
    if (e?.type === "reply.received" && Date.parse(e.createdAt) > Date.now() - 15_000) setNewReply(true);
    if (e?.type.startsWith("friendship.")) setFriendsKey((k) => k + 1);
  });

  const withdraw = async (id: string) => {
    await api(`/api/bottles/${encodeURIComponent(id)}/withdraw`, { method: "POST", body: {} }).catch(() => {});
    refreshSent();
  };

  const devSwitcher = session.devMode ? (
    <label className="flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1 text-xs text-ui-ink shadow-sm backdrop-blur-sm">
      <span className="rounded-full bg-lavender-haze/50 px-2 py-0.5">Dev · fixture people</span>
      <select
        value={actor.profileId}
        onChange={async (e) => {
          await api("/api/auth/dev-login", { method: "POST", body: { profileId: e.target.value } }).catch(() => {});
          window.location.reload();
        }}
        className="bg-transparent"
        aria-label="Act as fixture identity"
      >
        {!DEV_IDENTITIES.some((d) => d.id === actor.profileId) && <option value={actor.profileId}>{session.profile?.displayName ?? "Me"}</option>}
        {DEV_IDENTITIES.map((d) => (
          <option key={d.id} value={d.id}>
            {d.label}
          </option>
        ))}
      </select>
    </label>
  ) : null;

  return (
    <WorkspaceShell
      active={panel}
      onActiveChange={(p) => {
        setPanel(p);
        if (p === "inbox") setNewReply(false);
      }}
      attention={{ inbox: newReply }}
      panels={{
        inbox: <Inbox session={session} />,
        network: <FriendsPanel refreshKey={friendsKey} />,
        sent: <SentPanel bottles={sent} now={() => new Date()} onWithdraw={withdraw} />,
        me: <ProfileForm initial={session.profile as never} submitLabel="Save" />,
      }}
    >
      <GooseWorld
        stream={stream}
        actor={actor}
        adapter={adapter}
        onReleased={refreshSent}
        onOpenConversation={() => {
          setNewReply(false);
          setPanel("inbox");
        }}
        corner={devSwitcher}
        onOpenFriends={() => setPanel("network")}
      />
    </WorkspaceShell>
  );
}
