"use client";

import { routeLabel, type RunView, type IslandState } from "@/features/discovery/state";
import { JourneyGraph } from "@/features/network/JourneyGraph";
import seaStill from "@/assets/world/sea-still.webp";
import isleMe from "@/assets/world/islands/side-me.webp";
import isle1 from "@/assets/world/islands/friend-1.webp";
import isle2 from "@/assets/world/islands/friend-2.webp";
import isle3 from "@/assets/world/islands/friend-4.webp";
import boardImg from "@/assets/world/islands/board.webp";

const ISLES = [isle1, isle2, isle3];

/** A painted island standing on the water at (x, y), w wide, with a line of foam at its base. */
function Isle({ img, x, y, w, dim = false }: { img: { src: string; width: number; height: number }; x: number; y: number; w: number; dim?: boolean }) {
  const h = w * (img.height / img.width);
  return (
    <g style={dim ? { filter: "saturate(.35) brightness(1.08)" } : undefined}>
      <image href={img.src} x={x - w / 2} y={y - h * 0.97} width={w} height={h} opacity="0.25" transform={`translate(0 ${2 * y}) scale(1 -1)`} />
      <image href={img.src} x={x - w / 2} y={y - h * 0.97} width={w} height={h} />
      <ellipse cx={x} cy={y} rx={w * 0.48} ry="2.4" fill="#fbfdf9" opacity="0.6" />
    </g>
  );
}

export interface DesignProps {
  view: RunView;
}

const phaseText = (i: IslandState) =>
  i.phase === "failed" ? `couldn't search (${i.failReason?.replace("_", " ")})` : i.phase === "completed" ? (i.candidatesFound > 0 ? `${i.candidatesFound} promising` : "nothing clear") : i.phase === "running" ? "exploring" : "chosen";

/** A. Islands: three shores on the lake, the goose's research made visible. */
export function IslandsDesign({ view }: DesignProps) {
  const slots = [0, 1, 2] as const;
  const pos = [
    { x: 105, y: 150 },
    { x: 280, y: 112 },
    { x: 455, y: 150 },
  ];
  return (
    <div className="space-y-3">
      <svg viewBox="0 0 560 300" className="w-full rounded-2xl" role="img" aria-label="Research islands">
        <image href={seaStill.src} width="560" height="300" preserveAspectRatio="xMidYMid slice" />
        {slots.map((slot) => {
          const i = view.islands.find((x) => x.slot === slot);
          const p = pos[slot]!;
          if (!i) return null;
          return <path key={slot} d={`M280,262 Q${(280 + p.x) / 2},${(262 + p.y) / 2 + 40} ${p.x},${p.y + 6}`} fill="none" stroke="#fff3dd" strokeOpacity={i ? 0.9 : 0.4} strokeDasharray="1 9" strokeLinecap="round" strokeWidth={3} />;
        })}
        <Isle img={isleMe} x={280} y={268} w={150} />
        {slots.map((slot) => {
          const i = view.islands.find((x) => x.slot === slot);
          const p = pos[slot]!;
          const ring = !i ? "#f7f4ec" : i.phase === "failed" ? "#c98a8c" : i.phase === "completed" ? "#718b70" : "#e5a05e";
          const progress = !i ? 0 : i.phase === "completed" || i.phase === "failed" ? 1 : Math.min(0.9, (i.candidatesFound + (i.profilesScanned ? 1 : 0)) / Math.max(4, i.profilesScanned + 1));
          if (!i) return null;
          const label = i.label;
          const lw = Math.max(64, label.length * 6.6 + 22);
          return (
            <g key={slot} opacity={i ? 1 : 0.45}>
              {i?.phase === "running" && <ellipse cx={p.x} cy={p.y - 24} rx="78" ry="44" fill="#fff3d6" opacity="0.5" className="animate-pulse motion-reduce:animate-none" style={{ filter: "blur(10px)" }} />}
              <Isle img={ISLES[slot]!} x={p.x} y={p.y} w={120} dim={!i || i.phase === "failed"} />
              <circle cx={p.x + 52} cy={p.y - 58} r="11" fill="#fffaf0" stroke="#d8c09a" strokeWidth="1" />
              <circle cx={p.x + 52} cy={p.y - 58} r="7" fill="none" stroke={ring} strokeWidth={3} strokeLinecap="round" strokeDasharray={`${progress * 44} 44`} transform={`rotate(-90 ${p.x + 52} ${p.y - 58})`} />
              <g transform={`translate(${p.x} ${p.y + 20})`}>
                <image href={boardImg.src} x={-lw / 2} y="-12" width={lw} height="23" preserveAspectRatio="none" />
                <text y="3.5" textAnchor="middle" className="font-display text-[12px]" fill="#3f2a1c">{label}</text>
              </g>
              <text x={p.x} y={p.y + 44} textAnchor="middle" className="scene-text fill-white text-[11px] font-medium">{i ? phaseText(i) : ""}</text>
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
      <ol aria-live="polite" className="max-h-56 overflow-auto paper-field rounded-xl p-3 text-ui-ink/80">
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
          <div key={slot} className={`rounded-2xl p-3 ${i ? "paper-flat" : "paper-flat opacity-50"}`}>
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
