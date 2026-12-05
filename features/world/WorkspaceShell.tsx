"use client";
/**
 * Workspace shell (W1, spec §3): ~56px activity rail, one contextual panel (~340px) at a time,
 * and the lake filling the rest. On phones the rail becomes a bottom bar and the panel a sheet.
 * Other lanes plug their panels in through `panels`; Wajeeh owns this entry point.
 */
import { useState, type ReactNode } from "react";

export const PANEL_IDS = ["home", "inbox", "network", "sent", "me"] as const;
export type PanelId = (typeof PANEL_IDS)[number];

const LABELS: Record<PanelId, string> = { home: "Goose", inbox: "Inbox", network: "Flock", sent: "Sent bottles", me: "You" };

const ICONS: Record<PanelId, ReactNode> = {
  home: <path d="M7 15c0-3 2-5 5-5 1.5 0 2-1.5 2-3a2 2 0 0 1 4 0v1l2 1-2 1c0 4-3 8-8 8H7c-1.5 0-3-1-3-3z" />,
  inbox: (
    <>
      <rect x="3.5" y="6" width="17" height="12" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  network: (
    <>
      <circle cx="6" cy="17" r="2.5" />
      <circle cx="18" cy="17" r="2.5" />
      <circle cx="12" cy="6.5" r="2.5" />
      <path d="M7.5 15 11 8.8M16.5 15 13 8.8M8.5 17h7" />
    </>
  ),
  sent: <path d="M4 12 20 5l-4 14-4.5-5.5zM11.5 13.5 20 5" />,
  me: (
    <>
      <circle cx="12" cy="9" r="3.5" />
      <path d="M5 19.5c1.2-3 3.8-4.5 7-4.5s5.8 1.5 7 4.5" />
    </>
  ),
};

type Props = {
  panels: Partial<Record<Exclude<PanelId, "home">, ReactNode>>;
  /** Small dot on rail items with something new (no counts: spec says no excessive badges). */
  attention?: Partial<Record<PanelId, boolean>>;
  active?: PanelId;
  onActiveChange?: (id: PanelId) => void;
  children: ReactNode;
};

export function WorkspaceShell({ panels, attention = {}, active: controlled, onActiveChange, children }: Props) {
  const [own, setOwn] = useState<PanelId>("home");
  const active = controlled ?? own;
  const select = (id: PanelId) => {
    const next = id === active && id !== "home" ? "home" : id;
    setOwn(next);
    onActiveChange?.(next);
  };
  const panel = active !== "home" ? panels[active] : null;

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-ui-background text-ui-ink">
      <nav
        aria-label="Workspace"
        className="z-20 order-last flex shrink-0 items-center justify-around paper-panel border-t border-[var(--paper-edge)] py-1.5 max-md:absolute max-md:inset-x-0 max-md:bottom-0 md:order-first md:w-[var(--activity-rail-width)] md:flex-col md:justify-start md:gap-1 md:border-r md:border-t-0 md:py-3"
      >
        {PANEL_IDS.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => select(id)}
            aria-pressed={active === id}
            aria-label={attention[id] ? `${LABELS[id]} (new)` : LABELS[id]}
            title={LABELS[id]}
            className={`group relative grid size-10 place-items-center rounded-xl transition ${active === id ? "paper-flat text-ui-ink" : "text-ui-muted hover:bg-goose-cream/70 hover:text-ui-ink"} ${id === "me" ? "md:mt-auto" : ""}`}
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {ICONS[id]}
            </svg>
            {active === id && <span className="absolute -left-[7px] top-2.5 hidden h-5 w-[3px] rounded-full bg-deep-water md:block" aria-hidden />}
            {attention[id] && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-goose-bill" aria-hidden />}
          </button>
        ))}
      </nav>

      {panel && (
        <aside
          aria-label={LABELS[active]}
          className="paper-panel z-10 flex flex-col border-[var(--paper-edge)] max-md:absolute max-md:inset-x-0 max-md:bottom-14 max-md:max-h-[62dvh] max-md:rounded-t-2xl max-md:border-t max-md:shadow-[var(--paper-lift)] md:w-[var(--workspace-panel-width)] md:shrink-0 md:border-r"
        >
          <header className="flex items-center justify-between px-4 pb-2 pt-4">
            <h2 className="font-display text-xl">{LABELS[active]}</h2>
            <button type="button" onClick={() => select("home")} aria-label="Close panel" className="grid size-8 place-items-center rounded-lg text-ui-muted transition hover:bg-goose-cream hover:text-ui-ink focus-visible:outline-2 focus-visible:outline-deep-water">
              <svg viewBox="0 0 16 16" className="size-4" aria-hidden><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{panel}</div>
        </aside>
      )}

      <main className="min-w-0 flex-1 max-md:pb-14">
        <div className="relative h-full">{children}</div>
      </main>
    </div>
  );
}
