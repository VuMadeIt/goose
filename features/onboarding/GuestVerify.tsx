"use client";
import { useState } from "react";
import { api, ApiError } from "./api";

/**
 * Lightweight verified identity for guests (spec §2 step 6, §14): email -> 6-digit code.
 * Used by the invite page before a first reply. Never a sign-up wall before the message is read.
 */
export function GuestVerify({ onVerified, intro }: { onVerified: (guestId: string) => void; intro?: string }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"email" | "code">("email");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ devCode?: string }>("/api/auth/guest/start", { body: { email } });
      setDevCode(r.devCode ?? null);
      setStage("code");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't send a code");
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ actor: { guestId: string } }>("/api/auth/guest/verify", { body: { email, code } });
      onVerified(r.actor.guestId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't verify that code");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <p className="text-ui-muted">{intro ?? "To reply, confirm your email. No account or app needed; it just keeps the conversation yours."}</p>
      {stage === "email" ? (
        <form onSubmit={send} className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="guest-email">Email</label>
          <input id="guest-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="min-w-0 flex-1 rounded-lg border border-ui-muted/30 bg-white/80 px-3 py-2" />
          <button disabled={busy} className="rounded-lg bg-deep-water px-4 py-2 font-medium text-white disabled:opacity-50">Send code</button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-2">
          <p>We sent a 6-digit code to <b>{email}</b>.{" "}<button type="button" className="underline" onClick={() => setStage("email")}>Change</button></p>
          {devCode && <p className="rounded bg-sunset-apricot/30 px-2 py-1 font-mono text-xs">Dev mode code: {devCode}</p>}
          <div className="flex gap-2">
            <label className="sr-only" htmlFor="guest-code">Code</label>
            <input id="guest-code" inputMode="numeric" pattern="\d{6}" maxLength={6} required autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} className="w-32 rounded-lg border border-ui-muted/30 bg-white/80 px-3 py-2 font-mono tracking-widest" />
            <button disabled={busy} className="rounded-lg bg-deep-water px-4 py-2 font-medium text-white disabled:opacity-50">Verify</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="text-red-800">{error}</p>}
    </div>
  );
}
