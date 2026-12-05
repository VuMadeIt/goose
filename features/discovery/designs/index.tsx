"use client";

import { routeLabel, type RunView, type IslandState } from "@/features/discovery/state";
import { JourneyGraph } from "@/features/network/JourneyGraph";

export interface DesignProps {
  view: RunView;
}

const phaseText = (i: IslandState) =>
  i.phase === "failed" ? `couldn't search (${i.failReason?.replace("_", " ")})` : i.phase === "completed" ? (i.candidatesFound > 0 ? `${i.candidatesFound} promising` : "nothing clear") : i.phase === "running" ? "exploring" : "chosen";

/** A. Islands: three shores on the lake, the goose's research made visible. */
export function IslandsDesign({ view }: DesignProps) {
  const slots = [0, 1, 2] as const;
  const pos = [
    { x: 110, y: 120 },
    { x: 280, y: 80 },
    { x: 450, y: 120 },
  ];
  return (
    <div className="space-y-3">
      <svg viewBox="0 0 560 300" className="w-full rounded-2xl" role="img" aria-label="Research islands">
        <defs>
          <linearGradient id="lake" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f2b99a" />
            <stop offset="0.45" stopColor="#dda7a9" />
            <stop offset="1" stopColor="#78a9ad" />
          </linearGradient>
        </defs>
        <rect width="560" height="300" fill="url(#lake)" />
        <ellipse cx="280" cy="270" rx="70" ry="16" fill="#a3b99a" />
        <text x="280" y="296" textAnchor="middle" className="fill-ui-ink text-[12px]">your dock</text>
        {slots.map((slot) => {
          const i = view.islands.find((x) => x.slot === slot);
          const p = pos[slot]!;
          const fill = !i ? "#f7f4ec" : i.phase === "failed" ? "#dda7a9" : i.phase === "completed" ? "#718b70" : "#a3b99a";
          const progress = !i ? 0 : i.phase === "completed" || i.phase === "failed" ? 1 : Math.min(0.9, (i.candidatesFound + (i.profilesScanned ? 1 : 0)) / Math.max(4, i.profilesScanned + 1));
          return (
            <g key={slot} opacity={i ? 1 : 0.35}>
              <path d={`M280,262 Q${(280 + p.x) / 2},${(262 + p.y) / 2 + 40} ${p.x},${p.y + 24}`} fill="none" stroke="#f7f4ec" strokeOpacity={0.7} strokeDasharray="4 6" strokeWidth={2} />
              <ellipse cx={p.x} cy={p.y + 18} rx="58" ry="14" fill="#527c8d" opacity={0.25} />
              <ellipse cx={p.x} cy={p.y} rx="52" ry="20" fill={fill} className={i?.phase === "running" ? "animate-pulse motion-reduce:animate-none" : ""} />
              <circle cx={p.x} cy={p.y - 34} r="12" fill="none" stroke="#f7f4ec" strokeOpacity={0.5} strokeWidth={3} />
              <circle cx={p.x} cy={p.y - 34} r="12" fill="none" stroke="#e5a05e" strokeWidth={3} strokeDasharray={`${progress * 75} 75`} transform={`rotate(-90 ${p.x} ${p.y - 34})`} />
              <text x={p.x} y={p.y + 50} textAnchor="middle" className="fill-ui-ink text-[13px] font-medium">{i?.label ?? "…"}</text>
              <text x={p.x} y={p.y + 66} textAnchor="middle" className="fill-ui-ink/70 text-[11px]">{i ? phaseText(i) : ""}</text>
            </g>
          );
        })}
      </svg>
      <p aria-live="polite" className="text-sm text-ui-ink">{view.log.at(-1)?.text ?? "Tell the goose who you're looking for."}</p>
    </div>
  );
}

/** B. Ledger: IDE-like event log with per-network progress bars. */
export function LedgerDesign({ view }: DesignProps) {
  return (
    <div className="grid gap-3 font-mono text-[13px]">
      <div className="grid gap-2">
        {view.islands.map((i) => (
          <div key={i.slot} className="grid grid-cols-[110px_1fr_auto] items-center gap-2">
            <span className="truncate text-ui-ink">{i.label}</span>
            <div className="h-1.5 rounded bg-ui-ink/10">
              <div className={`h-1.5 rounded ${i.phase === "failed" ? "bg-dusty-rose" : "bg-water-teal"}`} style={{ width: `${i.phase === "completed" || i.phase === "failed" ? 100 : Math.min(95, i.candidatesFound * 12 + (i.profilesScanned ? 10 : 0))}%` }} />
            </div>
            <span className="text-ui-muted">{phaseText(i)}</span>
          </div>
        ))}
      </div>
      <ol aria-live="polite" className="max-h-56 overflow-auto rounded-lg bg-ui-ink/5 p-3 text-ui-ink/80">
        {view.log.map((l) => (
          <li key={l.seq}>
            <span className="text-ui-muted">{String(l.seq).padStart(2, "0")} </span>
            {l.text}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** C. Constellation: radial journey graph of every suggested route. */
export function ConstellationDesign({ view }: DesignProps) {
  return (
    <div className="space-y-2">
      <JourneyGraph routeLabels={view.result?.routeLabels ?? {}} islands={view.islands} candidates={view.result?.candidates ?? []} />
      <p className="text-xs text-ui-muted">Dashed lines are suggested routes from research, not messages sent.</p>
    </div>
  );
}

/** D. Tides: one column per shore with live counts. */
export function TidesDesign({ view }: DesignProps) {
  return (
    <div className="grid grid-cols-3 gap-3">
      {[0, 1, 2].map((slot) => {
        const i = view.islands.find((x) => x.slot === slot);
        return (
          <div key={slot} className={`rounded-2xl p-3 ${i ? "bg-ui-background" : "bg-ui-background/40"}`}>
            <p className="font-medium text-ui-ink">{i?.label ?? "—"}</p>
            <p className="text-xs text-ui-muted">{i ? "searching their circle" : "not used"}</p>
            {i && (
              <dl className="mt-3 space-y-1 text-sm">
                <div className="flex justify-between"><dt className="text-ui-muted">in their circle</dt><dd>{i.profilesScanned}</dd></div>
                <div className="flex justify-between"><dt className="text-ui-muted">promising</dt><dd>{i.candidatesFound}</dd></div>
                <div className="flex justify-between"><dt className="text-ui-muted">status</dt><dd>{phaseText(i)}</dd></div>
                {i.partialNetwork && <p className="text-xs text-ui-muted">only part of this circle was visible</p>}
              </dl>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** E. Quiet: one sentence and a plain route list. Works with animation off. */
export function QuietDesign({ view }: DesignProps) {
  return (
    <div className="space-y-2">
      <p aria-live="polite" className="text-lg text-ui-ink">{view.log.at(-1)?.text ?? "Tell the goose who you're looking for."}</p>
      {view.result && (
        <ul className="text-sm text-ui-ink/80">
          {view.result.candidates.map((c) => (
            <li key={c.candidateRowId}>
              You → {c.paths.map((p) => routeLabel(view.result?.routeLabels ?? {}, p)).join(" / ")} → {c.displayLabel}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const DESIGNS = [
  { id: "islands", name: "Islands", Component: IslandsDesign },
  { id: "ledger", name: "Ledger", Component: LedgerDesign },
  { id: "constellation", name: "Constellation", Component: ConstellationDesign },
  { id: "tides", name: "Tides", Component: TidesDesign },
  { id: "quiet", name: "Quiet", Component: QuietDesign },
] as const;
