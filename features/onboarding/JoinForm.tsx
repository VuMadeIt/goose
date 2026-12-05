"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";

/**
 * Join Goose from a friend's invite QR (server/auth/join.ts): name, Instagram, a line about you,
 * what you're into. Then you're in, and friends with whoever invited you. Phone-first.
 */
export function JoinForm({ code }: { code: string }) {
  const router = useRouter();
  const [inviter, setInviter] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [form, setForm] = useState({ displayName: "", instagram: "", bio: "", interests: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ inviterName: string }>(`/api/auth/join?code=${encodeURIComponent(code)}`)
      .then((r) => setInviter(r.inviterName))
      .catch((e) => setProblem(e instanceof ApiError ? e.message : "Couldn't open this invite. Check your connection and try again."));
  }, [code]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/join", { body: { code, ...form } });
      router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't join just now. Try again.");
      setBusy(false);
    }
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const field = "w-full rounded-xl border border-ui-muted/30 bg-white px-3 py-3 text-base";
  return (
    <main className="flex min-h-screen flex-1 items-start justify-center bg-gradient-to-b from-lavender-haze via-dusty-rose to-water-teal px-4 py-10">
      <div className="w-full max-w-md space-y-5 rounded-3xl bg-goose-cream/95 p-6 text-ui-ink shadow-xl">
        {problem ? (
          <p role="alert" className="text-sm">{problem}</p>
        ) : !inviter ? (
          <p className="text-sm text-ui-muted">Opening your invite…</p>
        ) : (
          <>
            <header className="space-y-1">
              <h1 className="text-2xl font-semibold">{inviter} invited you to Goose</h1>
              <p className="text-sm text-ui-muted">Tell your goose who you are. Friends of your friends can then find you when they&apos;re looking for someone like you.</p>
            </header>
            <form onSubmit={submit} className="space-y-4">
              <label className="block space-y-1">
                <span className="text-sm font-medium">Your name</span>
                <input required maxLength={80} autoComplete="name" value={form.displayName} onChange={set("displayName")} className={field} />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Instagram <span className="font-normal text-ui-muted">(optional)</span></span>
                <input autoCapitalize="none" autoCorrect="off" spellCheck={false} value={form.instagram} onChange={set("instagram")} placeholder="@yourhandle or a profile link" className={field} />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">A line about you</span>
                <textarea maxLength={280} rows={2} value={form.bio} onChange={set("bio")} placeholder="2nd year CS, I make beats and run on weekends" className={field} />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">What you&apos;re into</span>
                <input value={form.interests} onChange={set("interests")} placeholder="music production, running, startups" className={field} />
                <span className="text-xs text-ui-muted">Separate with commas. This is how people find you.</span>
              </label>
              <button disabled={busy} className="w-full rounded-xl bg-deep-water px-4 py-3 text-base font-medium text-white disabled:opacity-50">
                {busy ? "Joining…" : "Join Goose"}
              </button>
              {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
              <p className="text-xs text-ui-muted">No password, ever. Only your name, the line about you and your interests are used to match you. Geese may bring you messages from friends of friends; you can turn that off in your profile.</p>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
