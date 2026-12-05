"use client";
import { useState } from "react";
import type { ForwardRequestView, IssuedInvite } from "@/shared/contracts";
import { api, ApiError } from "@/features/onboarding/api";
import { INVITE_OPTION_LABELS, inviteText, type InviteOption } from "@/server/delivery/invite-copy";

export type ForwardRef = { token: string } | { id: string };

/**
 * "Can you pass this on?" (spec §14). The intermediary sees the exact approved message and
 * suggestions from their own network, confirms who they actually know (or adds someone),
 * or declines at no cost. They paste the invite into their own DM; Goose never sends it.
 */
export function ForwardCard({ view, fref, forwarderFirstName, onActed, onDismiss }: {
  view: ForwardRequestView; fref: ForwardRef; forwarderFirstName: string;
  /** Called after accept/decline succeeds, so a parent list can keep this card visible while it refetches. */
  onActed?: () => void;
  onDismiss?: () => void;
}) {
  const [known, setKnown] = useState<Record<string, boolean>>({});
  const [extra, setExtra] = useState("");
  const [addExtra, setAddExtra] = useState(view.suggestions.length === 0);
  const [invites, setInvites] = useState<Array<IssuedInvite & { label: string }> | null>(null);
  const [declined, setDeclined] = useState(false);
  const [option, setOption] = useState<InviteOption>("A");
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recipients = [
    ...view.suggestions.filter((s) => known[s.candidateRowId]).map((s) => ({ candidateRowId: s.candidateRowId, confirmedKnown: true as const, label: s.label })),
    ...(addExtra && extra.trim() ? [{ candidateRowId: null, confirmedKnown: true as const, label: extra.trim() }] : []),
  ];

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ invites: IssuedInvite[] }>("/api/forward/accept", { body: { ref: fref, recipients } });
      setInvites(r.invites.map((inv, i) => ({ ...inv, label: recipients[i]?.label ?? "Someone you know" })));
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

  async function copy(id: string, text: string) {
    await navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(id);
  }

  const dismiss = onDismiss && <button onClick={onDismiss} className="text-xs text-ui-muted underline">Done</button>;
  if (declined) return <div className="space-y-2 rounded-xl bg-white/80 p-4 text-sm"><p>No problem. {view.senderFirstName} will just see that it wasn&apos;t passed on, with no reason.</p>{dismiss}</div>;

  if (invites) {
    return (
      <div className="space-y-3 rounded-xl bg-white/85 p-4 text-sm">
        <h3 className="font-semibold">Thanks for passing it on</h3>
        <p className="text-ui-muted">Paste this into your own DM or text. Each link works once, for one person, until the message expires. Goose doesn&apos;t send anything for you.</p>
        <div role="radiogroup" aria-label="Invite wording" className="flex flex-wrap gap-1">
          {(Object.keys(INVITE_OPTION_LABELS) as InviteOption[]).map((o) => (
            <button key={o} role="radio" aria-checked={option === o} onClick={() => setOption(o)} className={`rounded-full px-2.5 py-0.5 text-xs ${option === o ? "bg-deep-water text-white" : "bg-ui-muted/10"}`}>{INVITE_OPTION_LABELS[o]}</button>
          ))}
        </div>
        {invites.map((inv) => {
          const text = inviteText(option, inv.url, forwarderFirstName);
          return (
            <div key={inv.deliveryId} className="space-y-1.5 rounded-lg border border-ui-muted/20 p-3">
              <p className="text-xs font-medium text-ui-muted">For {inv.label}</p>
              <pre className="whitespace-pre-wrap font-sans text-sm [overflow-wrap:anywhere]">{text}</pre>
              <div className="flex gap-3 text-xs">
                <button onClick={() => copy(inv.deliveryId, text)} className="rounded bg-deep-water px-2 py-1 text-white">{copied === inv.deliveryId ? "Copied" : "Copy message"}</button>
                <button onClick={() => copy(`${inv.deliveryId}-url`, inv.url)} className="underline">Copy link only</button>
              </div>
            </div>
          );
        })}
        {dismiss}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl bg-white/85 p-4 text-sm shadow-sm ring-1 ring-ui-muted/10">
      <h3 className="text-base font-semibold">Can you pass this on?</h3>
      <p className="text-ui-muted">{view.senderFirstName} sent a goose looking for someone who&apos;d get this:</p>
      <blockquote className="whitespace-pre-wrap rounded-lg border-l-4 border-sunset-apricot bg-goose-cream/70 px-3 py-2 italic">{view.messageBody}</blockquote>
      {view.suggestions.length > 0 && (
        <fieldset className="space-y-1.5">
          <legend className="mb-1 font-medium">Goose thinks they might be in your circle</legend>
          {view.suggestions.map((s) => (
            <label key={s.candidateRowId} className="flex items-center gap-2 rounded-lg border border-ui-muted/20 px-3 py-2">
              <input type="checkbox" checked={!!known[s.candidateRowId]} onChange={(e) => setKnown((k) => ({ ...k, [s.candidateRowId]: e.target.checked }))} />
              <span>I know <b>{s.label}</b></span>
            </label>
          ))}
        </fieldset>
      )}
      {addExtra ? (
        <label className="block space-y-1">
          <span className="font-medium">{view.suggestions.length ? "Someone else I know" : "Who would you pass it to?"}</span>
          <input value={extra} maxLength={80} onChange={(e) => setExtra(e.target.value)} placeholder="A name or note, just for you" className="w-full rounded-lg border border-ui-muted/30 bg-white px-3 py-2" />
          <span className="text-xs text-ui-muted">Only you see this note.</span>
        </label>
      ) : (
        <button onClick={() => setAddExtra(true)} className="text-xs underline">Someone else fits better</button>
      )}
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button disabled={busy || recipients.length === 0} onClick={accept} className="rounded-lg bg-deep-water px-4 py-2 font-medium text-white disabled:opacity-40">Pass it on</button>
        <button disabled={busy} onClick={decline} className="rounded-lg px-3 py-2 text-ui-muted underline">Not this time</button>
      </div>
      <p className="text-xs text-ui-muted">Only confirm people you actually know. You&apos;re the trusted link.</p>
    </div>
  );
}
