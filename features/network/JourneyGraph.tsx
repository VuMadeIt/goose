"use client";

import { useState } from "react";
import type { Candidate, CandidatePath } from "@/shared/contracts";
import { routeLabel, type IslandState } from "@/features/discovery/state";

const PHASE_FILL: Record<IslandState["phase"], string> = {
  selected: "var(--color-lavender-haze)",
  running: "var(--color-water-teal)",
  completed: "var(--color-sage-grass)",
  failed: "var(--color-dusty-rose)",
};

/**
 * Radial journey graph: you → (friend or mutual) → suggested person. Research paths are drawn
 * dashed: they are suggestions, not deliveries. External people stay anonymous.
 */
export function JourneyGraph({ islands, candidates, routeLabels }: { islands: IslandState[]; candidates: Candidate[]; routeLabels: Record<string, string> }) {
  const label = (p: CandidatePath) => routeLabel(routeLabels, p);
  const [hover, setHover] = useState<string | null>(null);
  const W = 560;
  const H = 460;
  const cx = W / 2;
  const cy = H / 2;
  const mids = new Map<string, { x: number; y: number; label: string; fill: string }>();
  const labels = [...new Set([...islands.map((i) => i.label), ...candidates.flatMap((c) => c.paths.map((p) => label(p)))])];
  labels.forEach((label, i) => {
    const a = -Math.PI / 2 + (i - (labels.length - 1) / 2) * 0.9;
    const island = islands.find((x) => x.label === label);
    mids.set(label, { x: cx + Math.cos(a) * 130, y: cy + 50 + Math.sin(a) * 105, label, fill: island ? PHASE_FILL[island.phase] : "var(--color-sage-grass)" });
  });
  const anchorX = (c: Candidate) => {
    const xs = c.paths.map((p) => mids.get(label(p))?.x ?? cx);
    return xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  };
  const targets = [...candidates]
    .sort((a, b) => anchorX(a) - anchorX(b))
    .map((c, i, all) => {
      const a = -Math.PI / 2 + (i - (all.length - 1) / 2) * (all.length > 4 ? 0.42 : 0.55);
      return { c, x: cx + Math.cos(a) * 250, y: cy + 50 + Math.sin(a) * 215 };
    });

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Journey graph of suggested routes">
      {targets.flatMap(({ c, x, y }) =>
        c.paths.map((p, j) => {
          const m = mids.get(label(p)) ?? null;
          const from = m ?? { x: cx, y: cy + 50 };
          const active = hover === c.candidateRowId;
          return (
            <path
              key={`${c.candidateRowId}-${j}`}
              d={`M${from.x},${from.y} Q${(from.x + x) / 2},${(from.y + y) / 2 - 30} ${x},${y}`}
              fill="none"
              stroke={active ? "var(--color-goose-bill)" : "var(--color-deep-water)"}
              strokeOpacity={active ? 0.9 : 0.35}
              strokeWidth={active ? 2.5 : 1.5}
              strokeDasharray={p.verified ? undefined : "5 5"}
            />
          );
        }),
      )}
      {[...mids.values()].map((m) => (
        <path key={`e-${m.label}`} d={`M${cx},${cy + 50} Q${(cx + m.x) / 2},${(cy + 50 + m.y) / 2 + 20} ${m.x},${m.y}`} fill="none" stroke="var(--color-moss-accent)" strokeOpacity={0.5} strokeWidth={2} />
      ))}
      <circle cx={cx} cy={cy + 50} r={18} fill="var(--color-sunset-apricot)" />
      <text x={cx} y={cy + 86} textAnchor="middle" className="fill-ui-ink text-[12px]">
        You
      </text>
      {[...mids.values()].map((m) => (
        <g key={m.label}>
          <circle cx={m.x} cy={m.y} r={14} fill={m.fill} />
          <text x={m.x} y={m.y - 20} textAnchor="middle" className="fill-ui-ink text-[12px]">
            {m.label}
          </text>
        </g>
      ))}
      {targets.map(({ c, x, y }) => (
        <g key={c.candidateRowId} onMouseEnter={() => setHover(c.candidateRowId)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(c.candidateRowId)} onBlur={() => setHover(null)} tabIndex={0}>
          <circle cx={x} cy={y} r={c.isStrong ? 11 : 8} fill={c.ref.kind === "profile" ? "var(--color-water-teal)" : "var(--color-ui-background)"} stroke="var(--color-deep-water)" strokeWidth={1.5} />
          <text x={x} y={y + 24} textAnchor="middle" className="fill-ui-muted text-[11px]">
            {c.displayLabel.length > 18 ? "Someone" : c.displayLabel}
          </text>
        </g>
      ))}
    </svg>
  );
}
