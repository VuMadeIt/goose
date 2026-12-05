"use client";
/** Sent bottles with a calm countdown (spec §2 step 5). Status only; no popularity counts. */
import { useEffect, useState } from "react";
import type { Bottle } from "@/shared/contracts";
import { formatRemaining } from "@/server/bottles/expiry";

const STATUS_TEXT: Record<Bottle["status"], string> = { draft: "Draft", active: "On the water", expired: "Drifted away", withdrawn: "Withdrawn" };

export function SentPanel({ bottles, now, onWithdraw }: { bottles: Bottle[]; now: () => Date; onWithdraw?: (id: string) => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  if (bottles.length === 0) return <p className="text-sm text-ui-muted">No bottles yet. Tell Goose what you&apos;re looking for.</p>;
  return (
    <ul className="space-y-2">
      {bottles.map((b) => (
        <li key={b.id} className="rounded-xl bg-white/70 p-3 text-sm">
          <p className="line-clamp-2">{b.body}</p>
          <div className="mt-1.5 flex items-center justify-between text-xs text-ui-muted">
            <span>
              {STATUS_TEXT[b.status]}
              {b.status === "active" && b.expiresAt && ` · ${formatRemaining(b.expiresAt, now())}`}
            </span>
            {b.status === "active" && onWithdraw && (
              <button type="button" onClick={() => onWithdraw(b.id)} className="rounded px-1.5 py-0.5 hover:bg-ui-background hover:text-ui-ink">
                Withdraw
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
