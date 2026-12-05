"use client";
import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const supabaseInBrowser = () => (url && anon ? createBrowserClient(url, anon) : null);

/** Email one-time-code sign-in for full accounts (Supabase Auth). Renders nothing useful if Supabase isn't configured. */
export function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const client = supabaseInBrowser();
  if (!client) return <p className="text-sm text-ui-muted">Sign-in isn&apos;t configured on this server.</p>;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await client!.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    if (error) setError("Couldn't send a code to that address");
    else setSent(true);
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await client!.auth.verifyOtp({ email, token: code.trim(), type: "email" });
    if (error) setError("That code didn't match or has expired");
    else onSignedIn();
  }

  const input = "rounded-lg border border-ui-muted/30 bg-white/80 px-3 py-2";
  return (
    <div className="space-y-2 text-sm">
      {!sent ? (
        <form onSubmit={send} className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="signin-email">Email</label>
          <input id="signin-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={`${input} min-w-0 flex-1`} />
          <button className="rounded-lg bg-deep-water px-4 py-2 font-medium text-white">Email me a code</button>
        </form>
      ) : (
        <form onSubmit={verify} className="flex gap-2">
          <label className="sr-only" htmlFor="signin-code">Code</label>
          <input id="signin-code" inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} className={`${input} w-32 font-mono tracking-widest`} />
          <button className="rounded-lg bg-deep-water px-4 py-2 font-medium text-white">Sign in</button>
        </form>
      )}
      {error && <p role="alert" className="text-red-800">{error}</p>}
    </div>
  );
}
