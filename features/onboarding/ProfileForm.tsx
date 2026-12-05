"use client";
import { useState } from "react";
import { api, ApiError, type SessionInfo } from "./api";
import { GooseAvatar } from "@/features/world/GooseAvatar";

type Profile = NonNullable<SessionInfo["profile"]>;

/**
 * Signup / edit profile form (spec §5.0 step 1). Wajeeh owns where it sits in the shell.
 * Only asks for what matching needs; the Instagram handle is optional and no password is ever requested.
 */
export function ProfileForm({ initial, onSaved, submitLabel }: { initial?: Profile | null; onSaved?: (p: Profile) => void; submitLabel?: string }) {
  const editing = !!initial;
  const [displayName, setDisplayName] = useState(initial?.displayName ?? "");
  const [bio, setBio] = useState(initial?.bio ?? "");
  const [interests, setInterests] = useState((initial?.interests ?? []).join(", "));
  const [goals, setGoals] = useState(initial?.goals ?? "");
  const [instagramHandle, setHandle] = useState(initial?.instagramHandle ?? "");
  const [discoverable, setDiscoverable] = useState(initial?.discoverable ?? true);
  const [deliveryOptIn, setDeliveryOptIn] = useState(initial?.deliveryOptIn ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    const body = {
      displayName, bio, goals, instagramHandle: instagramHandle || null, discoverable, deliveryOptIn,
      interests: interests.split(",").map((s) => s.trim()).filter(Boolean),
    };
    try {
      const r = await api<{ profile: Profile }>(editing ? "/api/profiles/me" : "/api/profiles", { method: editing ? "PATCH" : "POST", body });
      setSaved(true);
      onSaved?.(r.profile);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  const field = "w-full paper-field rounded-xl px-3 py-2";
  return (
    <form onSubmit={submit} className="space-y-3 text-sm">
      {/* your goose: its colour and accessory follow your name */}
      <div className="flex items-center gap-3 pb-1">
        <GooseAvatar key={displayName.trim().toLowerCase()} name={displayName || "you"} className="rise-in size-14" />
        <p className="text-xs text-ui-muted">This goose stands for you in other people&apos;s inboxes.</p>
      </div>
      <label className="block space-y-1">
        <span className="font-medium">Name</span>
        <input required maxLength={80} value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={field} />
      </label>
      <label className="block space-y-1">
        <span className="font-medium">A line about you</span>
        <textarea maxLength={280} rows={2} value={bio} onChange={(e) => setBio(e.target.value)} className={field} />
      </label>
      <label className="block space-y-1">
        <span className="font-medium">Interests</span>
        <input value={interests} onChange={(e) => setInterests(e.target.value)} placeholder="indie games, zines, climbing" className={field} />
        <span className="text-xs text-ui-muted">Comma separated, up to 10. Only what you&apos;re happy to match on.</span>
      </label>
      <label className="block space-y-1">
        <span className="font-medium">What are you hoping to find?</span>
        <input maxLength={280} value={goals} onChange={(e) => setGoals(e.target.value)} className={field} />
      </label>
      <label className="block space-y-1">
        <span className="font-medium">Instagram handle <span className="font-normal text-ui-muted">(optional)</span></span>
        <input value={instagramHandle} onChange={(e) => setHandle(e.target.value)} placeholder="@handle" className={field} />
        <span className="text-xs text-ui-muted">We never ask for your password.</span>
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={discoverable} onChange={(e) => setDiscoverable(e.target.checked)} className="mt-1" />
        <span>Friends of friends can find me through Goose</span>
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={deliveryOptIn} onChange={(e) => setDeliveryOptIn(e.target.checked)} className="mt-1" />
        <span>Geese may bring me messages from friends of friends</span>
      </label>
      <div className="flex items-center gap-3">
        <button disabled={busy} className="paper-btn paper-btn-teal px-4 py-2 disabled:opacity-50">{submitLabel ?? (editing ? "Save" : "Create my profile")}</button>
        {saved && <span role="status" className="text-moss-accent">Saved</span>}
        {error && <span role="alert" className="text-red-800">{error}</span>}
      </div>
    </form>
  );
}
