"use client";
import { useState } from "react";
import type { ForwardRequestView, IssuedInvite } from "@/shared/contracts";
import { api, ApiError } from "@/features/onboarding/api";
import { INVITE_OPTION_LABELS, type InviteOption } from "@/server/delivery/invite-copy";
import { rememberInvites, ShareInvite, type SavedInvite } from "./ShareInvite";

export type ForwardRef = { token: string } | { id: string };

/**
 * "Can you pass this on?" (spec §14). The intermediary sees the exact approved message and
 * suggestions from their own network, confirms who they actually know (or adds someone),
 * or declines at no cost. They paste the invite into their own DM; Goose never sends it.
 */
export function ForwardCard({ view, fref, forwarderFirstName, profileId, onActed, onDismiss, bare }: {
  view: ForwardRequestView;
  /** Render without its own card, inside a page that already draws the paper sheet. */
  bare?: boolean; fref: ForwardRef; forwarderFirstName: string;
  /** Keeps issued links on this device so they can be shared again later (see ShareInvite). */
  profileId?: string;
  /** Called after accept/decline succeeds, so a parent list can keep this card visible while it refetches. */
  onActed?: () => void;
  onDismiss?: () => void;
}) {
  const [known, setKnown] = useState<Record<string, boolean>>({});
  const [extra, setExtra] = useState("");
  const [addExtra, setAddExtra] = useState(view.suggestions.length === 0);
  const [invites, setInvites] = useState<SavedInvite[] | null>(null);
  const [declined, setDeclined] = useState(false);
  const [option, setOption] = useState<InviteOption>("A");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recipients = [
    ...view.suggestions.filter((s) => known[s.candidateRowId]).map((s) => ({ candidateRowId: s.candidateRowId, confirmedKnown: true as const, label: s.label, greet: greetFor(s.label) })),
    ...(addExtra && extra.trim() ? [{ candidateRowId: null, confirmedKnown: true as const, label: extra.trim(), greet: null }] : []),
  ];

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ invites: IssuedInvite[] }>("/api/forward/accept", { body: { ref: fref, recipients: recipients.map((x) => ({ candidateRowId: x.candidateRowId, confirmedKnown: x.confirmedKnown, label: x.label })) } });
      const saved: SavedInvite[] = r.invites.map((inv, i) => ({
        deliveryId: inv.deliveryId, url: inv.url, label: recipients[i]?.label ?? "Someone you know", greet: recipients[i]?.greet ?? null,
        forwarderFirstName, expiresAt: inv.expiresAt, savedAt: new Date().toISOString(),
      }));
      if (profileId) rememberInvites(profileId, saved);
      setInvites(saved);
      onActed?.();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't pass it on");
    } finally {
      setBusy(false);
    }
  }

  async function decline() {
    setBusy(true);
    try {
      await api("/api/forward/decline", { body: { ref: fref } });
      setDeclined(true);
      onActed?.();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't decline");
    } finally {
      setBusy(false);
    }
  }

  const shell = bare ? "space-y-4 font-display text-lg" : "paper space-y-3 rounded-2xl p-4 text-sm";
  const dismiss = onDismiss && <button onClick={onDismiss} className="text-xs text-ui-muted underline">Done</button>;
  if (declined) return <div className={shell}><p>No problem. {view.senderFirstName} will just see that it wasn&apos;t passed on, with no reason.</p>{dismiss}</div>;

  if (invites) {
    return (
      <div className={shell}>
        <h3 className="font-display text-lg">Thanks for passing it on</h3>
        <p className="text-ui-muted">Last step: send it yourself. Copy the message into your own DM or text, or show the QR code if they&apos;re with you. Goose doesn&apos;t send anything for you.</p>
        <div role="radiogroup" aria-label="Invite wording" className="flex flex-wrap gap-1">
          {(Object.keys(INVITE_OPTION_LABELS) as InviteOption[]).map((o) => (
            <button key={o} role="radio" aria-checked={option === o} onClick={() => setOption(o)} className={`rounded-full px-2.5 py-0.5 text-xs ${option === o ? "bg-deep-water text-goose-cream" : "paper-chip"}`}>{INVITE_OPTION_LABELS[o]}</button>
          ))}
        </div>
        {invites.map((inv) => <ShareInvite key={inv.deliveryId} invite={inv} option={option} />)}
        {dismiss}
      </div>
    );
  }

  return (
    <div className={shell}>
      <h3 className={`font-display ${bare ? "text-center text-5xl leading-tight" : "text-xl"}`}>Can you pass this on?</h3>
      <p className={bare ? "text-base" : "text-ui-muted"}>{view.senderFirstName} sent a goose looking for someone who&apos;d get this:</p>
      <blockquote className={`whitespace-pre-wrap paper-flat border-l-4 border-sunset-apricot italic ${bare ? "rounded-xl px-5 py-4 text-xl shadow-[0_2px_6px_rgb(120_90_60/0.12)]" : "rounded-lg px-3 py-2"}`}>{bare ? `“${view.messageBody}”` : view.messageBody}</blockquote>
      {view.suggestions.length > 0 && (
        <fieldset className="space-y-1.5">
          <legend className={`mb-1.5 ${bare ? "text-base" : "font-medium"}`}>Goose thinks they might be in your circle</legend>
          {view.suggestions.map((s) => (
            <label key={s.candidateRowId} className={`flex items-center paper-flat ${bare ? "gap-3 rounded-2xl px-4 py-3 text-xl" : "gap-2 rounded-xl px-3 py-2"}`}>
              <input type="checkbox" className={`${bare ? "size-5" : "size-4"} accent-deep-water`} checked={!!known[s.candidateRowId]} onChange={(e) => setKnown((k) => ({ ...k, [s.candidateRowId]: e.target.checked }))} />
              {bare ? <span><span className="sr-only">I know </span>{s.label}</span> : <span>I know <b>{s.label}</b></span>}
            </label>
          ))}
        </fieldset>
      )}
      {addExtra ? (
        <label className="block space-y-1">
          <span className="font-medium">{view.suggestions.length ? "Someone else I know" : "Who would you pass it to?"}</span>
          <input value={extra} maxLength={80} onChange={(e) => setExtra(e.target.value)} placeholder="A name or note, just for you" className="w-full paper-field rounded-xl px-3 py-2" />
          <span className="text-xs text-ui-muted">Only you see this note.</span>
        </label>
      ) : (
        <button onClick={() => setAddExtra(true)} className={`${bare ? "text-base" : "text-xs"} underline`}>Someone else fits better</button>
      )}
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <div className={`flex flex-wrap items-center gap-2 pt-1 ${bare ? "flex-col" : ""}`}>
        <button disabled={busy || recipients.length === 0} onClick={accept} className={`paper-btn paper-btn-teal ${bare ? "px-12 py-3 font-display text-2xl font-normal disabled:opacity-70" : "px-4 py-2 disabled:opacity-40"}`}>Pass it on</button>
        <button disabled={busy} onClick={decline} className={`rounded-lg px-3 py-2 text-ui-muted underline ${bare ? "text-lg" : ""}`}>Not this time</button>
      </div>
      <p className={`text-ui-muted ${bare ? "text-center text-sm italic" : "text-xs"}`}>Only confirm people you actually know. You&apos;re the trusted link.</p>
    </div>
  );
}

/** Greet a Goose suggestion by first name, an @handle as-is. */
function greetFor(label: string): string | null {
  const t = label.trim();
  if (!t) return null;
  return t.startsWith("@") ? t : t.split(/\s+/)[0];
}
