"use client";
import { useCallback, useEffect, useState } from "react";
import { getSession, type SessionInfo } from "./api";
import { ProfileForm } from "./ProfileForm";
import { SignIn, supabaseInBrowser } from "./SignIn";

/**
 * Renders children only for a signed-in profile. Otherwise walks the person through
 * a lightweight account: sign in (Supabase) then create a profile. A guest session is
 * not enough here (spec §14: forwarding is a trust act tied to a real identity).
 * A verified guest who signs up keeps their conversations.
 */
export function AccountGate({ reason, children }: { reason: string; children: (s: SessionInfo) => React.ReactNode }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const load = useCallback(() => {
    getSession().then(setSession).catch(() => setSession(null));
  }, []);
  useEffect(load, [load]);

  if (!session) return <p className="text-sm text-ui-muted">Loading…</p>;
  if (session.actor?.kind === "profile") return <>{children(session)}</>;

  const canSignIn = !!supabaseInBrowser();
  return (
    <div className="space-y-4">
      <p className="text-sm">{reason}</p>
      {session.needsProfile || !canSignIn ? (
        <>
          {!canSignIn && session.devMode && <p className="rounded bg-sunset-apricot/30 px-2 py-1 text-xs">Dev mode: no Supabase configured, so this creates a local profile.</p>}
          <ProfileForm onSaved={load} submitLabel="Create my Goose account" />
        </>
      ) : (
        <SignIn onSignedIn={load} />
      )}
    </div>
  );
}
