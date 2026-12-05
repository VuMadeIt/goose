"use client";
/**
 * Original 2.5D cozy island art (W1). Everything is hand-built SVG in the spec §4 sunset palette:
 * chunky earth cliffs, sandy rims, soft grass tops, puffy round trees, little homes, wooden bridges
 * and one small prop per shared interest. Decorative: aria-hidden; the caller labels the scene.
 */
import type { CSSProperties, ReactNode } from "react";
import { propFor, SQUASH, type IslandSpot, type PropKind } from "./layout";

/** Deterministic pseudo-random sequence from a seed in [0,1). */
export function rng(seed: number) {
  let s = Math.floor(seed * 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** A soft, irregular closed blob around (0,0): radius r, squashed for the ground plane. */
export function blob(r: number, seed: number, points = 12, wobble = 0.09): string {
  const rand = rng(seed);
  const pts = Array.from({ length: points }, (_, i) => {
    const a = (i / points) * Math.PI * 2;
    const k = 1 + (rand() * 2 - 1) * wobble;
    return [Math.cos(a) * r * k, Math.sin(a) * r * k * SQUASH * 1.1] as const;
  });
  // Closed Catmull-Rom → cubic Bézier.
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < points; i++) {
    const p0 = pts[(i - 1 + points) % points], p1 = pts[i], p2 = pts[(i + 1) % points], p3 = pts[(i + 2) % points];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return `${d} Z`;
}

const HUT_COLORS = ["#c7a3c9", "#f2b99a", "#9fbf9a", "#e7a3a6", "#a9c1d9"];

type IslandProps = {
  spot: IslandSpot;
  selected: boolean;
  /** Goose's research is exploring this friend's network right now. */
  researching: boolean;
  reduced: boolean;
  children?: ReactNode;
};

/** One island, drawn around its own origin: cliff, sand, grass, trees, home, props, name plate. */
export function Island({ spot, selected, researching, reduced, children }: IslandProps) {
  const { r, seed, kind } = spot;
  const found = kind === "found";
  const depth = Math.round(r * (found ? 0.3 : 0.34));
  // Someone Goose only guessed at (no evidence) stays faint; a real match is bright and glowing.
  const faint = found && !spot.strong;
  const top = blob(r, seed);
  const grass = blob(r * 0.84, seed + 0.13, 12, 0.07);
  const rand = rng(seed + 0.5);
  const grassFill = found ? "url(#is-grass-found)" : "url(#is-grass)";

  // Trees and flowers sit on the back half; props and the plate go in front.
  const trees = Array.from({ length: kind === "me" ? 4 : found ? 1 : 3 }, (_, i) => {
    const a = Math.PI + 0.35 + (i / 3) * (Math.PI - 0.7) + (rand() - 0.5) * 0.4;
    const k = 0.55 + rand() * 0.18;
    return { x: Math.cos(a) * r * k, y: Math.sin(a) * r * k * SQUASH, s: 0.75 + rand() * 0.45, fruit: rand() > 0.6, i };
  }).sort((a, b) => a.y - b.y);
  const flowers = Array.from({ length: found ? 3 : 7 }, () => {
    const a = rand() * Math.PI * 2;
    const k = 0.3 + rand() * 0.45;
    return { x: Math.cos(a) * r * k, y: Math.sin(a) * r * k * SQUASH, c: ["#f6c6cf", "#fff4dc", "#f2b99a", "#d9c2ec"][Math.floor(rand() * 4)] };
  });
  const props = spot.interests.slice(0, found ? 2 : 3).map(propFor);

  return (
    <g opacity={faint ? 0.72 : 1}>
      {/* glow while Goose researches this friend's network, or when selected */}
      {(researching || selected || spot.strong) && (
        <ellipse
          className={researching && !reduced ? "is-pulse" : ""}
          cx="0" cy={depth * 0.6} rx={r * 1.45} ry={r * 0.9}
          fill="url(#is-halo)"
          opacity={researching ? 1 : selected ? 0.8 : 0.7}
        />
      )}
      {/* water shadow and foam */}
      <ellipse cx="4" cy={depth + 10} rx={r * 1.12} ry={r * 0.6} fill="#2f5f6a" opacity="0.22" />
      <path d={blob(r * 1.1, seed + 0.07)} transform={`translate(0 ${depth + 2})`} fill="none" stroke="#f7fbf8" strokeWidth="2.5" opacity="0.5" className={reduced ? "" : "is-foam"} />
      {/* cliff: the top shape extruded down, darker with depth */}
      {Array.from({ length: Math.ceil(depth / 4) + 1 }, (_, i) => {
        const y = depth - i * 4;
        const t = i / Math.ceil(depth / 4);
        return <path key={i} d={top} transform={`translate(0 ${Math.max(0, y)})`} fill={found ? mix("#8f86a8", "#b7aecb", t) : mix("#8a6450", "#b98b6a", t)} />;
      })}
      <path d={top} transform={`translate(0 ${depth * 0.55})`} fill="none" stroke={found ? "#c9c0da" : "#c9a07c"} strokeWidth="2" opacity="0.6" />
      {/* sandy rim, grass top, sunlit highlight */}
      <path d={top} fill={found ? "#ece3ef" : "#f3dfc1"} />
      <path d={grass} transform="translate(0 -3)" fill={grassFill} />
      <path d={blob(r * 0.5, seed + 0.31, 10, 0.12)} transform={`translate(${-r * 0.18} ${-r * 0.12})`} fill="#fff6dc" opacity="0.22" />
      <path d={grass} transform="translate(0 -3)" fill="none" stroke="#fff3dd" strokeWidth="2" opacity="0.35" />

      {flowers.map((f, i) => (
        <g key={i} transform={`translate(${f.x.toFixed(1)} ${(f.y - 3).toFixed(1)})`}>
          <circle r="3.2" fill={f.c} />
          <circle cx="5" cy="2" r="2.6" fill={f.c} opacity="0.85" />
          <circle cx="2" cy="1" r="1.2" fill="#f7d77e" />
        </g>
      ))}
      {trees.map((t) => (
        <Tree key={t.i} x={t.x} y={t.y - 4} s={t.s * (found ? 0.85 : 1)} fruit={t.fruit} reduced={reduced} delay={t.i} />
      ))}

      {kind === "me" && <Cottage x={-8} y={-r * 0.12} />}
      {(kind === "friend" || kind === "mutual") && <Hut x={-r * 0.12} y={-r * 0.14} color={HUT_COLORS[Math.floor(seed * HUT_COLORS.length)]} />}
      {found && <Lantern x={-r * 0.05} y={-r * 0.1} lit={!!spot.strong} reduced={reduced} />}

      {props.map((p, i) => {
        const n = props.length;
        const x = (i - (n - 1) / 2) * Math.min(48, r * 0.42) + r * 0.12;
        const y = r * SQUASH * 0.42 + (i % 2) * 6;
        return <Prop key={`${p}-${i}`} kind={p} x={x} y={y} label={spot.interests[i]} />;
      })}

      {children}
      <NamePlate y={depth + 26} label={spot.label} kind={kind} />
    </g>
  );
}

function mix(a: string, b: string, t: number) {
  const pa = a.match(/\w\w/g)!.map((h) => parseInt(h, 16));
  const pb = b.match(/\w\w/g)!.map((h) => parseInt(h, 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(",")})`;
}

function NamePlate({ y, label, kind }: { y: number; label: string; kind: IslandSpot["kind"] }) {
  const text = label.length > 30 ? `${label.slice(0, 29)}…` : label;
  const fs = kind === "found" ? 15 : 14;
  const w = Math.max(70, text.length * fs * 0.56 + 28);
  const fill = kind === "me" ? "#fff6e8" : kind === "friend" || kind === "mutual" ? "#fbefe2" : "#f1eaf6";
  return (
    <g transform={`translate(0 ${y})`}>
      <rect x={-w / 2} y="-14" width={w} height="28" rx="14" fill={fill} stroke={kind === "found" ? "#c9bedb" : "#d9b99c"} strokeWidth="1.5" />
      <text y="5" textAnchor="middle" fontSize={fs} fontWeight={kind === "found" ? 500 : 650} fill="var(--ui-ink)" style={{ letterSpacing: 0.2 }}>
        {kind === "me" ? `${text} (you)` : text}
      </text>
    </g>
  );
}

export function Tree({ x, y, s, fruit, reduced, delay }: { x: number; y: number; s: number; fruit: boolean; reduced: boolean; delay: number }) {
  const style: CSSProperties = { transformOrigin: `${x}px ${y}px`, animationDelay: `${-delay * 1.7}s` };
  return (
    <g>
      <ellipse cx={x + 6 * s} cy={y + 2} rx={20 * s} ry={7 * s} fill="#4f7d5a" opacity="0.25" />
      <g className={reduced ? "" : "is-sway"} style={style}>
        <path d={`M ${x - 3.5 * s} ${y} Q ${x} ${y - 22 * s} ${x + 3.5 * s} ${y} Z`} fill="#8f6a52" />
        <rect x={x - 3 * s} y={y - 24 * s} width={6 * s} height={24 * s} rx={3 * s} fill="#8f6a52" />
        <circle cx={x} cy={y - 40 * s} r={21 * s} fill="#6f9a73" />
        <circle cx={x - 13 * s} cy={y - 32 * s} r={14 * s} fill="#7aa67b" />
        <circle cx={x + 13 * s} cy={y - 33 * s} r={14 * s} fill="#668f6b" />
        <circle cx={x - 5 * s} cy={y - 50 * s} r={12 * s} fill="#93bb8c" />
        <path d={`M ${x - 14 * s} ${y - 54 * s} A ${20 * s} ${20 * s} 0 0 1 ${x + 8 * s} ${y - 60 * s}`} stroke="#f6d7b0" strokeWidth={3 * s} fill="none" opacity="0.55" strokeLinecap="round" />
        {fruit && [[-9, -38], [8, -44], [2, -30]].map(([fx, fy], i) => <circle key={i} cx={x + fx * s} cy={y + fy * s} r={3 * s} fill="#f2a58c" />)}
      </g>
    </g>
  );
}

/** Your home: a small cottage with a warm window. */
function Cottage({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="6" cy="2" rx="50" ry="12" fill="#4f7d5a" opacity="0.25" />
      {/* side wall (shaded) and front wall */}
      <path d="M 14 0 L 38 -10 L 38 -46 L 14 -38 Z" fill="#ead8c4" />
      <rect x="-30" y="-38" width="44" height="38" rx="3" fill="#fbf1e3" />
      {/* roof: front gable and side slope */}
      <path d="M -36 -36 L -8 -66 L 20 -36 Z" fill="var(--dusty-rose)" />
      <path d="M -8 -66 L 16 -76 L 44 -46 L 20 -36 Z" fill="#d9958f" />
      <path d="M -36 -36 L -8 -66 L 20 -36" stroke="#c07f7d" strokeWidth="3" fill="none" strokeLinejoin="round" />
      <rect x="22" y="-80" width="8" height="14" rx="2" fill="#b07e66" />
      {/* door, window, step */}
      <rect x="-24" y="-24" width="13" height="24" rx="6" fill="#a97f62" />
      <circle cx="-14" cy="-12" r="1.4" fill="#f7d77e" />
      <rect x="-4" y="-28" width="13" height="12" rx="2" fill="#ffd9a0" />
      <path d="M 2.5 -28 V -16 M -4 -22 H 9" stroke="#e5b77e" strokeWidth="1.5" />
      <rect x="-28" y="-1" width="20" height="4" rx="2" fill="#d8c3ad" />
      {/* mailbox: letters arrive here */}
      <rect x="-50" y="-22" width="3" height="22" fill="#8f6a52" />
      <rect x="-56" y="-30" width="15" height="10" rx="5" fill="#a9c1d9" />
      <rect x="-42" y="-34" width="2" height="8" fill="#e7a3a6" />
    </g>
  );
}

/** A friend's place: a round little hut in their own color. */
function Hut({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="4" cy="2" rx="34" ry="9" fill="#4f7d5a" opacity="0.25" />
      <path d="M -26 0 Q -26 -30 0 -34 Q 26 -30 26 0 Z" fill="#fbf1e3" />
      <path d="M -32 -22 Q 0 -66 32 -22 Q 0 -30 -32 -22 Z" fill={color} />
      <path d="M -32 -22 Q 0 -30 32 -22" stroke="#00000022" strokeWidth="3" fill="none" />
      <path d="M -8 0 V -14 A 8 8 0 0 1 8 -14 V 0 Z" fill="#a97f62" />
      <circle cx="0" cy="-50" r="3" fill="#fff4dc" />
    </g>
  );
}

/** Someone Goose found: a lantern on a post, lit when there's real evidence. */
function Lantern({ x, y, lit, reduced }: { x: number; y: number; lit: boolean; reduced: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-2" y="-40" width="4" height="40" rx="2" fill="#8f6a52" />
      <path d="M -2 -40 Q 10 -46 14 -38" stroke="#8f6a52" strokeWidth="3" fill="none" />
      {lit && <circle className={reduced ? "" : "is-pulse"} cx="14" cy="-28" r="16" fill="url(#is-halo)" />}
      <rect x="8" y="-36" width="12" height="15" rx="4" fill={lit ? "#ffe2a8" : "#e9e2ee"} stroke="#a58aa8" strokeWidth="1.5" />
      <text x="14" y="-24.5" textAnchor="middle" fontSize="10" fontWeight="700" fill="#8b6f8f">?</text>
    </g>
  );
}

/** One small prop per interest. `label` becomes the tooltip. */
export function Prop({ kind, x, y, label }: { kind: PropKind; x: number; y: number; label?: string }) {
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
      {label && <title>{label}</title>}
      <ellipse cx="2" cy="1" rx="15" ry="4.5" fill="#4f7d5a" opacity="0.25" />
      {PROPS[kind](label ?? "")}
    </g>
  );
}

const PROPS: Record<PropKind, (label: string) => ReactNode> = {
  bowling: () => (
    <>
      {[-9, 0, 9].map((px, i) => (
        <g key={i} transform={`translate(${px} ${i === 1 ? -3 : 0})`}>
          <path d="M 0 -22 C 4 -22 4 -16 2.5 -13 C 6 -9 5 -2 3.5 0 H -3.5 C -5 -2 -6 -9 -2.5 -13 C -4 -16 -4 -22 0 -22 Z" fill="#fffaf2" stroke="#d6c8bc" strokeWidth="1" />
          <rect x="-3" y="-15.5" width="6" height="2" fill="#e7a3a6" />
        </g>
      ))}
      <circle cx="15" cy="-6" r="7" fill="#7f8fc0" />
      <circle cx="13" cy="-8" r="1.2" fill="#3f4a6e" />
      <circle cx="16" cy="-9" r="1.2" fill="#3f4a6e" />
    </>
  ),
  games: () => (
    <>
      <path d="M -11 0 V -30 Q -11 -34 -7 -34 H 7 Q 11 -34 11 -30 V 0 Z" fill="#c7a3c9" />
      <path d="M 11 -30 L 16 -32 V -3 L 11 0 Z" fill="#a988ad" />
      <rect x="-8" y="-29" width="16" height="12" rx="2" fill="#a9e0d6" />
      <path d="M -4 -24 h 3 M 2 -21 h 3" stroke="#5f8f88" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="-4" cy="-11" r="2" fill="#e7a3a6" />
      <circle cx="3" cy="-11" r="2" fill="#f7d77e" />
    </>
  ),
  music: () => (
    <>
      <ellipse cx="-2" cy="-9" rx="10" ry="9" fill="#d9a27c" />
      <circle cx="-2" cy="-9" r="3" fill="#8f6a52" />
      <rect x="-2.5" y="-36" width="4" height="22" rx="2" fill="#b07e66" transform="rotate(12 -2 -14)" />
      <path d="M 12 -30 v -10 l 7 -2 v 10" stroke="var(--ui-ink)" strokeWidth="1.6" fill="none" />
      <circle cx="11" cy="-30" r="2.4" fill="var(--ui-ink)" />
      <circle cx="18" cy="-32" r="2.4" fill="var(--ui-ink)" />
    </>
  ),
  art: () => (
    <>
      <path d="M -10 0 L -3 -32 M 10 0 L 3 -32 M 0 -32 V 2" stroke="#8f6a52" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="-12" y="-34" width="24" height="18" rx="2" fill="#fffaf2" stroke="#d6c8bc" />
      <path d="M -8 -22 Q -3 -30 2 -24 T 9 -28" stroke="#e7a3a6" strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="5" cy="-30" r="2.5" fill="#f7d77e" />
    </>
  ),
  books: () => (
    <>
      <rect x="-13" y="-7" width="26" height="7" rx="1.5" fill="#a9c1d9" />
      <rect x="-11" y="-14" width="22" height="7" rx="1.5" fill="#e7a3a6" />
      <rect x="-12" y="-21" width="23" height="7" rx="1.5" fill="#9fbf9a" />
      <path d="M -9 -19 h 16 M -8 -12 h 15 M -10 -5 h 19" stroke="#ffffff88" strokeWidth="1" />
      <path d="M 6 -21 l 3 -9 l 3 9" fill="#f7d77e" />
    </>
  ),
  garden: () => (
    <>
      <rect x="-15" y="-6" width="30" height="7" rx="3" fill="#b07e66" />
      {[-10, -3, 4, 11].map((px, i) => (
        <g key={i}>
          <path d={`M ${px} -6 V -18`} stroke="#6f9a73" strokeWidth="2" />
          <path d={`M ${px - 3.5} -18 Q ${px} -27 ${px + 3.5} -18 Q ${px} -15 ${px - 3.5} -18 Z`} fill={["#e7a3a6", "#f7d77e", "#c7a3c9", "#f2b99a"][i]} />
        </g>
      ))}
    </>
  ),
  cooking: () => (
    <>
      {[-12, -4, 4, 12].map((px) => <ellipse key={px} cx={px} cy="-2" rx="5" ry="3.5" fill="#bdb2a8" />)}
      <path d="M -6 -4 Q 0 -16 6 -4 Z" fill="#f2b99a" />
      <path d="M -11 -10 H 11 V -20 Q 11 -24 7 -24 H -7 Q -11 -24 -11 -20 Z" fill="#7f8fc0" />
      <path d="M -3 -27 q 3 -5 0 -9 M 3 -27 q 3 -5 0 -9" stroke="#ffffffaa" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </>
  ),
  code: () => (
    <>
      <path d="M -16 0 H 16 L 14 -10 H -14 Z" fill="#b07e66" />
      <path d="M -12 -10 L -9 -28 H 9 L 12 -10 Z" fill="#5e5a74" />
      <path d="M -9 -13 L -7 -25 H 7 L 9 -13 Z" fill="#a9e0d6" />
      <path d="M -3 -22 l -3 3 l 3 3 M 3 -22 l 3 3 l -3 3" stroke="#3f6f68" strokeWidth="1.4" fill="none" />
      <rect x="10" y="-16" width="5" height="6" rx="1.5" fill="#fffaf2" />
    </>
  ),
  climbing: () => (
    <>
      <path d="M -16 0 Q -18 -22 -4 -30 Q 12 -34 16 -14 Q 18 -2 12 0 Z" fill="#b9b0bf" />
      <path d="M -10 -18 Q 0 -26 10 -20" stroke="#ffffff55" strokeWidth="3" fill="none" />
      {[[-8, -10, "#e7a3a6"], [2, -20, "#f7d77e"], [8, -9, "#9fbf9a"], [-2, -14, "#a9c1d9"]].map(([cx, cy, c], i) => (
        <circle key={i} cx={cx as number} cy={cy as number} r="2.6" fill={c as string} />
      ))}
    </>
  ),
  running: () => (
    <>
      <path d="M -14 -2 Q -14 -12 -6 -12 L 0 -18 Q 6 -14 6 -9 Q 14 -8 15 -2 Z" fill="#e7a3a6" />
      <path d="M -15 -1 H 16" stroke="#fffaf2" strokeWidth="3" strokeLinecap="round" />
      <path d="M -4 -12 l 4 3 M -1 -15 l 4 3" stroke="#fffaf2" strokeWidth="1.4" />
    </>
  ),
  banner: (label) => {
    const word = (label.split(/\s+/)[0] ?? "").slice(0, 9);
    const w = Math.max(30, word.length * 6 + 12);
    return (
      <>
        <rect x="-2" y="-34" width="3" height="34" fill="#8f6a52" />
        <path d={`M 1 -33 H ${w} L ${w - 5} -26 L ${w} -19 H 1 Z`} fill="#f2b99a" />
        <text x={w / 2 + 0.5} y="-22.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="var(--ui-ink)">
          {word}
        </text>
      </>
    );
  },
};

/**
 * A wooden plank bridge (built friendship), a narrow footbridge (someone you know elsewhere, e.g. an
 * Instagram mutual) or a glowing rope line (someone found, not connected).
 */
export function BridgeArt({ a, b, kind, reduced, active }: { a: { x: number; y: number }; b: { x: number; y: number }; kind: "built" | "possible" | "mutual"; reduced: boolean; active: boolean }) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len; // perpendicular
  const sag = Math.min(18, len * 0.06);
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + sag };
  const at = (t: number) => ({
    x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mid.x + t * t * b.x,
    y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * mid.y + t * t * b.y,
  });
  const curve = (ox: number, oy: number) => `M ${a.x + ox} ${a.y + oy} Q ${mid.x + ox} ${mid.y + oy} ${b.x + ox} ${b.y + oy}`;

  if (kind === "possible") {
    return (
      <g>
        <path d={curve(0, 0)} stroke="#fff3dd" strokeWidth="10" fill="none" opacity="0.3" strokeLinecap="round" />
        <path d={curve(0, 0)} stroke={active ? "#ffcf8a" : "#f7c39b"} strokeWidth="4" fill="none" strokeDasharray="1 12" strokeLinecap="round" className={reduced ? "" : "is-flow"} />
        {[0.28, 0.52, 0.76].map((t) => {
          const p = at(t);
          return (
            <g key={t}>
              <ellipse cx={p.x} cy={p.y + 4} rx="12" ry="5" fill="#7fa77f" />
              <path d={`M ${p.x} ${p.y + 4} l 10 -3`} stroke="#5f8a62" strokeWidth="1.5" />
              <circle cx={p.x - 4} cy={p.y + 1} r="2.5" fill="#f6c6cf" />
            </g>
          );
        })}
      </g>
    );
  }

  if (kind === "mutual") {
    const steps = Math.max(5, Math.floor(len / 22));
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    return (
      <g>
        <path d={curve(3, 8)} stroke="#2f5f6a" strokeWidth="10" fill="none" opacity="0.14" strokeLinecap="round" />
        <path d={curve(0, 3)} stroke="#a98a72" strokeWidth="2.5" fill="none" />
        {Array.from({ length: steps }, (_, i) => {
          const p = at((i + 0.5) / steps);
          return <rect key={i} x={p.x - 4} y={p.y - 7} width="8" height="14" rx="2" fill={active ? "#efd2ad" : "#e2c3a0"} stroke="#b9946f" strokeWidth="1" transform={`rotate(${angle} ${p.x} ${p.y})`} />;
        })}
      </g>
    );
  }

  const planks = Math.max(6, Math.floor(len / 15));
  const half = 13;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return (
    <g>
      <path d={curve(4, 10)} stroke="#2f5f6a" strokeWidth={half * 1.8} fill="none" opacity="0.18" strokeLinecap="round" />
      {/* under-beams */}
      <path d={curve(nx * (half - 2), ny * (half - 2) + 3)} stroke="#8a6450" strokeWidth="4" fill="none" />
      <path d={curve(-nx * (half - 2), -ny * (half - 2) + 3)} stroke="#8a6450" strokeWidth="4" fill="none" />
      {Array.from({ length: planks }, (_, i) => {
        const p = at((i + 0.5) / planks);
        return <rect key={i} x={p.x - 5} y={p.y - half} width="10" height={half * 2} rx="2" fill={i % 2 ? "#c69a78" : "#d2a888"} stroke="#a97f62" strokeWidth="1" transform={`rotate(${angle} ${p.x} ${p.y})`} />;
      })}
      {/* rope rails on posts */}
      {[1, -1].map((side) => (
        <g key={side}>
          <path d={curve(nx * half * side, ny * half * side - 12)} stroke="#e9d2b4" strokeWidth="2" fill="none" />
          {[0.04, 0.5, 0.96].map((t) => {
            const p = at(t);
            return <rect key={t} x={p.x + nx * half * side - 2} y={p.y + ny * half * side - 14} width="4" height="15" rx="2" fill="#8f6a52" />;
          })}
        </g>
      ))}
    </g>
  );
}

/** Shared gradients and keyframes for the island scene. */
export function IslandDefs() {
  return (
    <defs>
      <linearGradient id="is-grass" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#b5d39f" />
        <stop offset="1" stopColor="#86b07f" />
      </linearGradient>
      <linearGradient id="is-grass-found" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#c9d8b8" />
        <stop offset="1" stopColor="#a6bba5" />
      </linearGradient>
      <radialGradient id="is-halo">
        <stop offset="0" stopColor="#ffe2b0" stopOpacity="0.85" />
        <stop offset="1" stopColor="#ffe2b0" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="is-sea" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#d9b8b6" />
        <stop offset="0.12" stopColor="#a9c0bf" />
        <stop offset="0.45" stopColor="var(--water-teal)" />
        <stop offset="1" stopColor="var(--deep-water)" />
      </linearGradient>
      <linearGradient id="is-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#b4a9cf" />
        <stop offset="0.55" stopColor="var(--dusty-rose)" />
        <stop offset="1" stopColor="var(--sunset-apricot)" />
      </linearGradient>
      <radialGradient id="is-sun">
        <stop offset="0" stopColor="#fff4e4" stopOpacity="1" />
        <stop offset="0.3" stopColor="#ffd9b8" stopOpacity="0.7" />
        <stop offset="1" stopColor="#ffd9b8" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

export const ISLAND_CSS = `
.is-sway { animation: is-sway 5.5s ease-in-out infinite alternate; }
.is-foam { animation: is-foam 4s ease-in-out infinite; }
.is-pulse { animation: is-pulse 2.2s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
.is-flow { animation: is-flow 1.4s linear infinite; }
.is-twinkle { animation: is-twinkle 3.2s ease-in-out infinite; }
.is-wave { animation: is-wave 7s ease-in-out infinite alternate; }
.is-paused *, .is-paused { animation-play-state: paused !important; }
@keyframes is-sway { from { transform: rotate(-1.8deg); } to { transform: rotate(1.8deg); } }
@keyframes is-foam { 0%,100% { opacity: .25; } 50% { opacity: .6; } }
@keyframes is-pulse { 0%,100% { opacity: .55; transform: scale(.95); } 50% { opacity: 1; transform: scale(1.05); } }
@keyframes is-flow { to { stroke-dashoffset: -22; } }
@keyframes is-twinkle { 0%,100% { opacity: 0; } 50% { opacity: .9; } }
@keyframes is-wave { from { transform: translateX(-12px); } to { transform: translateX(12px); } }
`;
