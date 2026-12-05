"use client";
import { useEffect, useState } from "react";
import type { ForwardRequestView } from "@/shared/contracts";
import { AccountGate } from "@/features/onboarding/AccountGate";
import { api, ApiError, type SessionInfo } from "@/features/onboarding/api";
import { ForwardCard } from "./ForwardCard";
import { LakeScene } from "./LakeScene";

function Loaded({ token, session }: { token: string; session: SessionInfo }) {
  const [view, setView] = useState<ForwardRequestView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<ForwardRequestView>("/api/forward/view", { body: { token } }).then(setView).catch((e) => setError(e instanceof ApiError && (e.code === "invalid" || e.code === "not_found") ? "This link looks incomplete or has expired. Ask the friend who sent it to copy it again." : e instanceof ApiError ? `${e.message.charAt(0).toUpperCase()}${e.message.slice(1)}.` : "Couldn't open this request."));
  }, [token]);
  if (error) return <p className="text-sm">{error}</p>;
  if (!view) return <p className="text-sm text-ui-muted">Loading…</p>;
  return <ForwardCard bare view={view} fref={{ token }} forwarderFirstName={session.profile?.displayName.split(/\s+/)[0] ?? "a friend"} profileId={session.actor?.kind === "profile" ? session.actor.profileId : undefined} />;
}

/** /forward/[token]: the link a sender gives an intermediary who isn't on Goose yet. */
export function ForwardPage({ token }: { token: string }) {
  return (
    <main className="relative flex min-h-screen flex-1 items-center justify-center overflow-hidden p-4">
      <LakeScene onDock />
      <div className="paper-torn paper-stack relative z-10 w-full max-w-xl space-y-3 px-10 py-9">
        <p className="text-xs uppercase tracking-wider text-ui-muted">Goose · a friend needs a hand</p>
        <AccountGate reason="A friend asked you to pass a message on to someone you know. Passing it on needs a quick Goose account, because you're vouching that you really know them.">
          {(s) => <Loaded token={token} session={s} />}
        </AccountGate>
      </div>
    </main>
  );
}
