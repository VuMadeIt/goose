"use client";
/**
 * Original 2.5D cozy island art (W1). Everything is hand-built SVG in the spec §4 sunset palette:
 * chunky earth cliffs, sandy rims, soft grass tops, puffy round trees, little homes, wooden bridges
 * and one small prop per shared interest. Decorative: aria-hidden; the caller labels the scene.
 */
import { Tree as NatureTree } from "../art/nature";
import type { ReactNode } from "react";
import { persp, SQUASH, type IslandSpot, type PropKind } from "./layout";
import spriteMe from "@/assets/world/islands/me.webp";
import spriteF1 from "@/assets/world/islands/friend-1.webp";
import spriteF2 from "@/assets/world/islands/friend-2.webp";
import spriteF3 from "@/assets/world/islands/friend-3.webp";
import spriteF4 from "@/assets/world/islands/friend-4.webp";
import spriteFound from "@/assets/world/islands/found.webp";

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


type IslandProps = {
  spot: IslandSpot;
  selected: boolean;
  /** Goose's research is exploring this friend's network right now. */
  researching: boolean;
  reduced: boolean;
  children?: ReactNode;
};

/**
 * Painted islands seen from just above the water (side profile). In sprite pixels: cx is the centre,
 * bottom the waterline, top the front edge of the grass, half the half-width at the waterline.
 */
const SPRITES = {
  me: { img: spriteMe, cx: 379.5, bottom: 299, top: 196, half: 373.5, smoke: { x: 443, y: 6 }, lantern: null },
  f1: { img: spriteF1, cx: 279.5, bottom: 261, top: 175, half: 271.5, smoke: { x: 225, y: 52 }, lantern: null },
  f2: { img: spriteF2, cx: 279.5, bottom: 285, top: 196, half: 268.5, smoke: { x: 370, y: 62 }, lantern: null },
  f3: { img: spriteF3, cx: 279, bottom: 307, top: 216, half: 267, smoke: { x: 200, y: 68 }, lantern: null },
  f4: { img: spriteF4, cx: 279, bottom: 280, top: 176, half: 271, smoke: { x: 214, y: 22 }, lantern: null },
  found: { img: spriteFound, cx: 259, bottom: 283, top: 202, half: 256, smoke: null, lantern: { x: 338, y: 128 } },
} as const;
const FRIEND_ART = ["f1", "f2", "f3", "f4"] as const;

function spriteFor(spot: IslandSpot) {
  if (spot.kind === "me") return SPRITES.me;
  if (spot.kind === "found") return SPRITES.found;
  return SPRITES[FRIEND_ART[Math.floor(spot.seed * 9973) % 4]!];
}

/** Height of the island's grass edge above the waterline (negative y), for things standing on it. */
export function islandTop(spot: IslandSpot) {
  const art = spriteFor(spot);
  return -(art.bottom - art.top) * (spot.r / art.half);
}

/** Wavy line along the water, from -w to w. */
function wave(w: number, y: number, amp: number, n = 7) {
  let d = `M ${(-w).toFixed(1)} ${y.toFixed(1)}`;
  const step = (2 * w) / n;
  for (let i = 0; i < n; i++) d += ` q ${(step / 2).toFixed(1)} ${(i % 2 ? amp : -amp).toFixed(1)} ${step.toFixed(1)} 0`;
  return d;
}

/** One island, drawn around the middle of its waterline: reflection, painted island, lapping water, sign, name board. */
export function Island({ spot, selected, researching, reduced, children }: IslandProps) {
  const { r, seed, kind } = spot;
  const found = kind === "found";
  // Someone Goose only guessed at (no evidence) stays faint; a real match is bright and glowing.
  const faint = found && !spot.strong;
  const art = spriteFor(spot);
  const k = r / art.half;
  const H = art.bottom * k;
  const sink = Math.max(3, r * 0.045);
  const at = (p: { x: number; y: number }) => ({ x: (p.x - art.cx) * k, y: (p.y - art.bottom) * k + sink });
  const chimney = art.smoke && at(art.smoke);
  const lantern = art.lantern && at(art.lantern);
  const img = { href: art.img.src, x: -art.cx * k, y: -H + sink, width: art.img.width * k, height: art.img.height * k };
  // Every interest is a carved plank on one signpost standing in the shallows (max two), so labels never overlap.
  const signs = spot.interests.slice(0, found ? 1 : 2);

  return (
    <g opacity={faint ? 0.72 : 1}>
      {/* glow while Goose researches this friend's network, or when selected */}
      {(researching || selected || spot.strong) && (
        <ellipse
          className={researching && !reduced ? "is-pulse" : ""}
          cx="0" cy={-H * 0.35} rx={r * 1.4} ry={H * 0.85}
          fill="url(#is-halo)"
          opacity={researching ? 1 : selected ? 0.85 : 0.65}
        />
      )}
      {/* the island mirrored in the water, broken up by ripples */}
      <g transform="scale(1 -1)" opacity="0.5" filter="url(#is-ripple)">
        <image {...img} mask="url(#is-refl)" />
      </g>
      {/* a soft ring on the water marks someone Goose found for you */}
      {found && spot.strong && (
        <ellipse cx="0" cy={sink} rx={r * 1.22} ry={Math.max(8, r * 0.13)} fill="none" stroke="#ffd98a" strokeWidth="3.5" strokeDasharray="2 10" strokeLinecap="round" opacity="0.95" className={reduced ? "" : "is-ring"} />
      )}
      <image {...img} />
      {/* the base sits in the water: a teal wash rises over the sand, foam laps at the edge */}
      <rect x={-r * 1.02} y={-sink * 1.4} width={r * 2.04} height={sink * 2.6} rx={sink * 1.3} fill="url(#is-lap)" />
      <path d={wave(r * 0.98, -sink * 0.15, 1.6)} stroke="#fbfdf9" strokeWidth="2" fill="none" opacity="0.75" strokeLinecap="round" className={reduced ? "" : "is-wave"} style={{ animationDuration: "5s", animationDelay: `${-seed * 5}s` }} />
      <path d={wave(r * 1.1, sink * 1.2, 1.4, 9)} stroke="#fbfdf9" strokeWidth="1.4" fill="none" opacity="0.45" strokeLinecap="round" className={reduced ? "" : "is-wave"} style={{ animationDuration: "6.5s", animationDelay: `${-seed * 3 - 2}s`, animationDirection: "alternate-reverse" }} />
      {!reduced && [0, 1].map((i) => (
        <ellipse key={i} cx="0" cy={sink * 0.8} rx={r * 1.06} ry={Math.max(5, r * 0.07)} fill="none" stroke="#fbfdf9" strokeWidth="1.3" className="is-lap" style={{ animationDelay: `${-(seed * 6 + i * 3)}s` }} />
      ))}

      {chimney && <Smoke x={chimney.x} y={chimney.y} reduced={reduced} delay={seed * 4} />}
      {lantern && (
        <circle cx={lantern.x} cy={lantern.y} r={r * 0.11} fill="#ffd98a" opacity={spot.strong ? 0.8 : 0.4} className={reduced ? "" : "is-pulse"} style={{ filter: "blur(4px)" }} />
      )}
      {!found && Array.from({ length: kind === "me" ? 2 : seed > 0.45 ? 1 : 0 }, (_, i) => (
        <Butterfly key={i} x={(i ? -1 : 1) * r * (0.3 + seed * 0.25)} y={islandTop(spot) - r * (0.12 + i * 0.12)} color={["#f6c6cf", "#fff1c9", "#d9c2ec"][(i + Math.floor(seed * 3)) % 3]} delay={seed * 9 + i * 3} reduced={reduced} />
      ))}

      {signs.length > 0 && <Signpost x={-r * 0.98} y={sink * 0.6} labels={signs} scale={Math.max(1.05, Math.min(1.4, r / 95))} />}

      {children}
      <NamePlate y={sink + Math.max(22, r * 0.2)} label={spot.label} kind={kind} reduced={reduced} delay={seed * 4} />
    </g>
  );
}

/** Splits a label into at most two short lines (word-wrapped, ellipsis if it still doesn't fit). */
function wrap(label: string, max = 15): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of label.split(/\s+/)) {
    if (!line) line = word;
    else if ((line + " " + word).length <= max) line += " " + word;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  const two = lines.slice(0, 2).map((l) => (l.length > max ? `${l.slice(0, max - 1)}…` : l));
  if (lines.length > 2) two[1] = `${two[1].slice(0, max - 1)}…`;
  return two;
}

/** Small symbols carved into a sign plank, picked by keyword. Paths fit a 10×10 box centred on 0,0. */
const GLYPHS: Array<[RegExp, string]> = [
  [/basket|soccer|football|sport|intramural|volley|tennis|hockey|ball/, "M -4.5 0 A 4.5 4.5 0 1 0 4.5 0 A 4.5 4.5 0 1 0 -4.5 0 M -4.5 0 H 4.5 M 0 -4.5 V 4.5 M -3 -3.4 Q 0 0 -3 3.4 M 3 -3.4 Q 0 0 3 3.4"],
  [/compet|tournament|contest|pitch|award|win/, "M -3.5 -4.5 H 3.5 V -1.5 A 3.5 3.5 0 0 1 -3.5 -1.5 Z M -3.5 -3.5 H -5 V -2 Q -5 0 -3 0 M 3.5 -3.5 H 5 V -2 Q 5 0 3 0 M 0 1.8 V 3.5 M -2.5 4.5 H 2.5"],
  [/entrepren|startup|founder|business|idea|innovat|venture/, "M -2 3 H 2 M -1.5 4.6 H 1.5 M -2 3 Q -2 1 -3.2 -0.4 A 3.8 3.8 0 1 1 3.2 -0.4 Q 2 1 2 3"],
  [/content|video|photo|film|youtube|tiktok|creat|vlog|stream/, "M -5 -2.5 H 2 V 3.5 H -5 Z M 2 -0.5 L 5 -2.5 V 3.5 L 2 1.5 M -3.5 -4.5 A 1.2 1.2 0 1 0 -1.1 -4.5 A 1.2 1.2 0 1 0 -3.5 -4.5"],
  [/hack|tech|\bai\b|data|software|code|coding|program|robot/, "M -4 -3.5 H 4 V 2 H -4 Z M -5.5 3.8 H 5.5 M -1.5 -1.8 L -3 -0.7 L -1.5 0.4 M 1.5 -1.8 L 3 -0.7 L 1.5 0.4"],
  [/music|band|\bdj\b|sing|song|guitar|piano|jazz/, "M -1 3 A 1.8 1.4 0 1 1 -1 2.9 V -4.5 L 4 -5.5 V 1.8 A 1.8 1.4 0 1 1 4 1.7 M -1 -2.5 L 4 -3.5"],
  [/book|read|writ|poe|study|research|journal/, "M 0 -3.5 Q -2.5 -5 -5 -4 V 4 Q -2.5 3 0 4.5 Q 2.5 3 5 4 V -4 Q 2.5 -5 0 -3.5 V 4.5"],
  [/volunteer|community|charity|dating|relationship|friend|mentor/, "M 0 4.5 L -4.2 0 A 2.4 2.4 0 1 1 0 -3.2 A 2.4 2.4 0 1 1 4.2 0 Z"],
  [/hik|climb|boulder|outdoor|camp|ski|snowboard|nature/, "M -5.5 4.5 L -1.5 -3 L 1 1 L 2.5 -1 L 5.5 4.5 Z M -2.8 -0.6 L -1.5 0.4 L -0.3 -0.8"],
  [/food|coffee|cook|bak|restaurant|tea|eat/, "M -4 -1 H 3 V 2 A 3 3 0 0 1 0 5 H -1 A 3 3 0 0 1 -4 2 Z M 3 0 H 4 A 1.4 1.4 0 0 1 4 2.8 H 3 M -2.5 -2.8 Q -1.5 -4 -2.5 -5.2 M 0.5 -2.8 Q 1.5 -4 0.5 -5.2"],
  [/art|design|draw|paint|illustrat|fashion|craft|knit/, "M 0 -4.8 A 4.8 4.3 0 1 0 0.5 4.4 Q 2 4.4 1.6 3 Q 1 1.6 2.6 1.4 H 3.5 Q 4.8 1.3 4.8 0 A 4.8 4.8 0 0 0 0 -4.8 M -2.5 -1.8 h 0.1 M 0.5 -2.8 h 0.1 M -2.8 1.2 h 0.1"],
  [/gym|fitness|lift|run|yoga|marathon|swim|cycl|bike/, "M -3 0 H 3 M -3 -2.5 V 2.5 M 3 -2.5 V 2.5 M -4.6 -1.5 V 1.5 M 4.6 -1.5 V 1.5"],
  [/language|travel|culture|international|abroad|exchange/, "M -4.8 0 A 4.8 4.8 0 1 0 4.8 0 A 4.8 4.8 0 1 0 -4.8 0 M -4.8 0 H 4.8 M 0 -4.8 Q -2.8 0 0 4.8 M 0 -4.8 Q 2.8 0 0 4.8"],
  [/game|esport|chess|board/, "M -3 -2.5 H 3 A 2.5 2.5 0 0 1 5 1 L 4.5 3 Q 3.8 4.5 2.5 3 L 1.5 2 H -1.5 L -2.5 3 Q -3.8 4.5 -4.5 3 L -5 1 A 2.5 2.5 0 0 1 -3 -2.5 M -3 -0.8 V 0.8 M -3.8 0 H -2.2 M 2.6 -0.5 h 0.1 M 3.4 0.6 h 0.1"],
  [/podcast|speak|debate|comedy|improv|theat|public/, "M -1.8 -2.8 A 1.8 1.8 0 0 1 1.8 -2.8 V 0.5 A 1.8 1.8 0 0 1 -1.8 0.5 Z M -3.5 0 A 3.5 3.5 0 0 0 3.5 0 M 0 3.5 V 5 M -2 5 H 2"],
];
const LEAF = "M -4 4 Q -4 -4 4 -4 Q 4 4 -4 4 Z M -4 4 L 1.5 -1.5";

function glyphFor(label: string): string {
  const t = label.toLowerCase();
  return GLYPHS.find(([re]) => re.test(t))?.[1] ?? LEAF;
}

/** One post, at most two planks, each up to two lines tall, so labels stay narrow and never overlap. */
function Signpost({ x, y, labels, scale = 1.35 }: { x: number; y: number; labels: string[]; scale?: number }) {
  const planks = labels.map((l) => wrap(l));
  const heights = planks.map((lines) => Math.max(14, 6 + lines.length * 8.5));
  const h = 14 + heights.reduce((a, b) => a + b + 3, 0);
  const tops = heights.map((_, i) => -h + 3 + heights.slice(0, i).reduce((a, b) => a + b + 3, 0));
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale.toFixed(2)})`}>
      <title>{labels.join(", ")}</title>
      {/* the post stands in the shallows: a little ripple where it meets the water */}
      <ellipse cx="0" cy="1" rx="7" ry="2" fill="none" stroke="#fbfdf9" strokeWidth="0.9" opacity="0.7" />
      <rect x="-1.8" y={-h} width="3.6" height={h + 1} rx="1.2" fill="#7d5438" />
      <rect x="-1.8" y="-3" width="3.6" height="4" fill="#527c8d" opacity="0.45" />
      {planks.map((lines, i) => {
        const w = Math.max(...lines.map((l) => l.length)) * 4.3 + 24;
        const ph = heights[i];
        const top = tops[i];
        const glyph = glyphFor(labels[i]);
        const textTop = top + ph / 2 - ((lines.length - 1) * 8.5) / 2 + 2.6;
        return (
          <g key={i}>
            <path d={`M 2 ${top} H ${w} L ${w + 5} ${top + ph / 2} L ${w} ${top + ph} H 2 Z`} fill={i % 2 ? "#c99463" : "#d4a172"} stroke="#8f6342" strokeWidth="0.8" />
            <path d={`M 4 ${top + 2.5} H ${w - 2}`} stroke="#f1cfa3" strokeWidth="1" opacity="0.6" />
            {/* carved symbol: dark groove with a light lower edge */}
            <g transform={`translate(10 ${top + ph / 2}) scale(0.78)`} fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d={glyph} stroke="#f3d3a8" strokeWidth="1.6" opacity="0.7" transform="translate(0.5 0.6)" />
              <path d={glyph} stroke="#5e3b26" strokeWidth="1.4" />
            </g>
            {lines.map((l, j) => (
              <text key={j} x="18" y={textTop + j * 8.5} fontSize="7.5" fontWeight="650" fill="#3f2a1c">
                {l}
              </text>
            ))}
          </g>
        );
      })}
    </g>
  );
}

function NamePlate({ y, label, kind, reduced, delay }: { y: number; label: string; kind: IslandSpot["kind"]; reduced: boolean; delay: number }) {
  const short = label.length > 26 ? `${label.slice(0, 25)}…` : label;
  const fs = kind === "me" ? 22 : kind === "found" ? 18 : 19;
  const w = Math.max(84, short.length * fs * 0.48 + 34);
  const h = fs * 1.75;
  const found = kind === "found";
  // A small painted board floating in front of the island, bobbing gently on the water.
  return (
    <g transform={`translate(0 ${y.toFixed(1)})`}>
      <ellipse cx="0" cy={h * 0.55} rx={w * 0.55} ry={h * 0.22} fill="#2f5f6a" opacity="0.22" style={{ filter: "blur(3px)" }} />
      <g className={reduced ? "" : "is-float"} style={{ animationDelay: `${-delay}s` }}>
        <rect x={-w / 2} y={-h / 2 + 2.5} width={w} height={h} rx="5" fill={found ? "#8f81ad" : "#6e4a33"} />
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="5" fill={found ? "url(#is-wood-found)" : "url(#is-wood)"} stroke={found ? "#8f81ad" : "#7d5438"} strokeWidth="1.2" />
        <path d={`M ${-w / 2 + 8} ${-h / 2 + 5} Q 0 ${-h / 2 + 3} ${w / 2 - 8} ${-h / 2 + 6} M ${-w / 2 + 14} ${h / 2 - 5} Q ${w * 0.1} ${h / 2 - 7} ${w / 2 - 18} ${h / 2 - 4}`} stroke={found ? "#f4eefb" : "#f1cfa3"} strokeWidth="1" fill="none" opacity="0.5" />
        {[-1, 1].map((sd) => <circle key={sd} cx={sd * (w / 2 - 7)} cy="0" r="1.8" fill={found ? "#6f6390" : "#5e3b26"} />)}
        <text y={fs * 0.36 + 0.9} textAnchor="middle" fontSize={fs} className="font-display" fill={found ? "#fbf8ff" : "#f6dcb4"} opacity="0.7">{short}</text>
        <text y={fs * 0.36} textAnchor="middle" fontSize={fs} className="font-display" fill={found ? "#3d3358" : "#3f2a1c"}>{short}</text>
        {kind === "me" && (
          <g transform={`translate(${w / 2 - 4} ${-h / 2 - 2}) rotate(8)`}>
            <rect x="-17" y="-9" width="34" height="16" rx="3" fill="#fffaf0" stroke="#d8c09a" strokeWidth="1" />
            <text y="3.5" textAnchor="middle" fontSize="10.5" fontWeight="650" fill="#527c8d">you</text>
          </g>
        )}
      </g>
    </g>
  );
}

export function Tree({ x, y, s, fruit, reduced, delay }: { x: number; y: number; s: number; fruit: boolean; reduced: boolean; delay: number }) {
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
      <NatureTree s={s * 0.72} seed={(x * 7.31 + y * 3.17) % 1} fruit={fruit} reduced={reduced} delay={delay} kind={delay % 3 === 2 ? "sage" : "green"} />
    </g>
  );
}

/** Three soft puffs drifting up from a chimney. */
function Smoke({ x, y, reduced, delay = 0 }: { x: number; y: number; reduced: boolean; delay?: number }) {
  if (reduced) return null;
  return (
    <g transform={`translate(${x} ${y})`} fill="#f7efe6">
      {[0, 1, 2].map((i) => (
        <circle key={i} r={4 + i} className="is-smoke" style={{ animationDelay: `${-(delay + i * 1.6)}s` }} />
      ))}
    </g>
  );
}

/** A butterfly flitting around a small loop over the grass. */
function Butterfly({ x, y, color, delay, reduced }: { x: number; y: number; color: string; delay: number; reduced: boolean }) {
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
      <g className={reduced ? "" : "is-flit"} style={{ animationDelay: `${-delay}s` }}>
        <g className={reduced ? "" : "is-flap"} style={{ animationDelay: `${-delay * 0.37}s` }}>
          <path d="M 0 0 Q -6 -7 -7 -2 Q -6 2 0 0 Z M 0 0 Q -5 4 -3 6 Q 0 5 0 0 Z" fill={color} />
          <path d="M 0 0 Q 6 -7 7 -2 Q 6 2 0 0 Z M 0 0 Q 5 4 3 6 Q 0 5 0 0 Z" fill={color} />
        </g>
        <path d="M 0 -3 V 4" stroke="#6b5a5a" strokeWidth="1" strokeLinecap="round" />
      </g>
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
 * Links across the water, sized for distance. A friendship is a path of mossy stepping stones; someone
 * you know off Goose gets a sparser line of pale stones; someone Goose found is a trail of lily pads
 * with a light drifting along it (nobody is connected until they reply).
 */
export function BridgeArt({ a, b, kind, reduced, active }: { a: { x: number; y: number }; b: { x: number; y: number }; kind: "built" | "possible" | "mutual"; reduced: boolean; active: boolean }) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const bend = Math.min(40, len * 0.08);
  const mid = { x: (a.x + b.x) / 2 + nx * bend, y: (a.y + b.y) / 2 + Math.abs(nx) * 6 };
  const at = (t: number) => ({
    x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mid.x + t * t * b.x,
    y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * mid.y + t * t * b.y,
  });
  const curve = `M ${a.x} ${a.y} Q ${mid.x} ${mid.y} ${b.x} ${b.y}`;
  const rand = rng((Math.abs(a.x * 7 + b.y * 13) % 997) / 997);

  if (kind === "possible") {
    const pads = Math.max(3, Math.floor(len / 70));
    return (
      <g>
        <path d={curve} stroke={active ? "#ffe2b0" : "#fff3dd"} strokeWidth="9" fill="none" opacity={active ? 0.5 : 0.22} strokeLinecap="round" style={{ filter: "blur(3px)" }} />
        <g className={reduced ? "" : "is-reveal"}>
          <path d={curve} stroke={active ? "#ffcf8a" : "#ffe0b8"} strokeWidth="3" fill="none" strokeDasharray="1 16" strokeLinecap="round" className={reduced ? "" : "is-flow"} />
        </g>
        {Array.from({ length: pads }, (_, i) => {
          const p = at((i + 0.6) / (pads + 0.2));
          const s = persp(p.y) * (0.85 + rand() * 0.3);
          return (
            <g key={i} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${s.toFixed(2)})`}>
              <g className={reduced ? "" : "is-float"} style={{ animationDelay: `${-i * 1.3}s` }}>
                <ellipse cx="1" cy="2.5" rx="14" ry="4.5" fill="#2f5f6a" opacity="0.18" />
                <path d="M 0 0 L 13 -2 A 13 4.6 0 1 1 9 -3.6 Z" fill="#88ad84" stroke="#5f8a62" strokeWidth="0.8" />
                <path d="M -6 -0.5 Q 0 1 6 -0.2" stroke="#b4cfa8" strokeWidth="0.8" fill="none" />
                {i % 2 === 0 && (
                  <g transform="translate(-4 -2)">
                    <path d="M -3 0 Q -3.5 -5 0 -6 Q 3.5 -5 3 0 Z" fill="#f6c6cf" />
                    <path d="M -1 0 Q 0 -4 1 0 Z" fill="#fff1f3" />
                  </g>
                )}
              </g>
            </g>
          );
        })}
      </g>
    );
  }

  const mutual = kind === "mutual";
  const gap = mutual ? 46 : 30;
  const stones = Math.max(4, Math.floor(len / gap));
  return (
    <g>
      {active && <path d={curve} stroke="#ffe2b0" strokeWidth="18" fill="none" opacity="0.4" strokeLinecap="round" style={{ filter: "blur(5px)" }} />}
      {Array.from({ length: stones }, (_, i) => {
        const p = at((i + 0.5) / stones);
        const s = persp(p.y) * (mutual ? 0.75 : 1) * (0.85 + rand() * 0.3);
        const tilt = (rand() - 0.5) * 16;
        const top = mutual ? "#e8dccb" : active ? "#d9c7a8" : "#c9b89c";
        return (
          <g key={i} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${s.toFixed(2)}) rotate(${tilt.toFixed(1)})`}>
            <ellipse cx="0" cy="4" rx="17" ry="5" fill="#2f5f6a" opacity="0.2" />
            <ellipse cx="0" cy="3.5" rx="15.5" ry="4.6" fill="none" stroke="#fbfdf9" strokeWidth="1.1" opacity="0.6" className={reduced ? "" : "is-foam"} style={{ animationDelay: `${-i * 0.7}s` }} />
            <path d="M -14 1 Q -15 -5 -6 -6.5 Q 4 -8 12 -5 Q 16 -2 14 2 Q 6 5 -6 4.5 Q -12 4 -14 1 Z" fill={mutual ? "#bfae98" : "#9c8a74"} />
            <path d="M -13 -1 Q -13 -6 -5 -7 Q 5 -8.5 12 -5.5 Q 14 -3 11 -1 Q 2 1 -8 0.5 Q -12 0.5 -13 -1 Z" fill={top} />
            {!mutual && <path d="M -9 -4.5 Q -4 -7 2 -6" stroke="#8fae79" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.85" />}
          </g>
        );
      })}
    </g>
  );
}

/** Shared gradients and keyframes for the island scene. */
export function IslandDefs() {
  return (
    <defs>
      <linearGradient id="is-grass" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#bcd986" />
        <stop offset="1" stopColor="#92bd68" />
      </linearGradient>
      <linearGradient id="is-grass-found" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#c9d8b8" />
        <stop offset="1" stopColor="#a6bba5" />
      </linearGradient>
      <linearGradient id="is-cliff-shade" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#4a2f3a" stopOpacity="0.22" />
        <stop offset="0.55" stopColor="#4a2f3a" stopOpacity="0.04" />
        <stop offset="1" stopColor="#fff1d6" stopOpacity="0.12" />
      </linearGradient>
      <linearGradient id="is-refl-g" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
        <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
      </linearGradient>
      <mask id="is-refl" maskContentUnits="objectBoundingBox">
        <rect width="1" height="1" fill="url(#is-refl-g)" />
      </mask>
      <filter id="is-ripple" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.006 0.09" numOctaves="2" seed="5" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="9" xChannelSelector="R" yChannelSelector="G" result="d" />
        <feColorMatrix in="d" type="matrix" values="0.55 0 0 0 0.12  0 0.6 0 0 0.2  0 0 0.6 0 0.22  0 0 0 1 0" result="t" />
        <feGaussianBlur in="t" stdDeviation="0.8" />
      </filter>
      <linearGradient id="is-lap" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#78a9ad" stopOpacity="0" />
        <stop offset="0.45" stopColor="#78a9ad" stopOpacity="0.7" />
        <stop offset="1" stopColor="#6c9ea3" stopOpacity="0.95" />
      </linearGradient>
      <linearGradient id="is-wood" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#dcae7a" />
        <stop offset="1" stopColor="#bd8a5c" />
      </linearGradient>
      <linearGradient id="is-wood-found" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#e6def0" />
        <stop offset="1" stopColor="#c4b8db" />
      </linearGradient>
      <radialGradient id="is-halo">
        <stop offset="0" stopColor="#ffe2b0" stopOpacity="0.85" />
        <stop offset="1" stopColor="#ffe2b0" stopOpacity="0" />
      </radialGradient>
      <filter id="is-watercolor" x="-15%" y="-25%" width="130%" height="150%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="1" seed="4" result="warp" />
        <feDisplacementMap in="SourceGraphic" in2="warp" scale="4" xChannelSelector="R" yChannelSelector="G" result="wob" />
        <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="1" seed="9" result="grain" />
        <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0.42  0 0 0 0 0.34  0 0 0 0 0.4  0 0 0 0.28 0" result="grainTint" />
        <feComposite in="grainTint" in2="wob" operator="in" result="grainIn" />
        <feMerge>
          <feMergeNode in="wob" />
          <feMergeNode in="grainIn" />
        </feMerge>
      </filter>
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
.is-ring { animation: is-ring 6s linear infinite; }
@keyframes is-ring { to { stroke-dashoffset: -120; } }
.is-pulse { animation: is-pulse 2.2s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
.is-flow { animation: is-flow 1.4s linear infinite; }
.is-twinkle { animation: is-twinkle 3.2s ease-in-out infinite; }
.is-wave { animation: is-wave 7s ease-in-out infinite alternate; }
.is-smoke { animation: is-smoke 4.8s ease-out infinite; transform-box: fill-box; transform-origin: center; opacity: 0; }
@keyframes is-smoke { 0% { transform: translate(0, 0) scale(.4); opacity: 0; } 20% { opacity: .65; } 100% { transform: translate(9px, -30px) scale(1.5); opacity: 0; } }
.is-flit { animation: is-flit 9s ease-in-out infinite; }
@keyframes is-flit { 0%,100% { transform: translate(0, 0); } 25% { transform: translate(16px, -10px); } 50% { transform: translate(4px, -20px); } 75% { transform: translate(-14px, -8px); } }
.is-flap { animation: is-flap .32s ease-in-out infinite alternate; transform-box: fill-box; transform-origin: center; }
@keyframes is-flap { from { transform: scaleX(1); } to { transform: scaleX(.35); } }
.is-reveal { animation: is-reveal 1.6s ease-out 1 both; }
@keyframes is-reveal { from { opacity: 0; } to { opacity: 1; } }
.is-hover > g { transition: transform .35s cubic-bezier(.2,.8,.3,1.3), filter .35s ease; }
.is-hover:hover > g { transform: translateY(-5px); filter: brightness(1.05) saturate(1.06); }
.is-float { animation: is-float 4.6s ease-in-out infinite; }
@keyframes is-float { 0%,100% { transform: translateY(0) rotate(0deg); } 50% { transform: translateY(1.6px) rotate(-0.6deg); } }
.is-lap { animation: is-lap 6s ease-out infinite; transform-box: fill-box; transform-origin: center; opacity: 0; }
@keyframes is-lap { 0% { transform: scale(.96); opacity: .55; } 100% { transform: scale(1.16); opacity: 0; } }
.is-paused *, .is-paused { animation-play-state: paused !important; }
@keyframes is-sway { from { transform: rotate(-1.8deg); } to { transform: rotate(1.8deg); } }
@keyframes is-foam { 0%,100% { opacity: .25; } 50% { opacity: .6; } }
@keyframes is-pulse { 0%,100% { opacity: .55; transform: scale(.95); } 50% { opacity: 1; transform: scale(1.05); } }
@keyframes is-flow { to { stroke-dashoffset: -22; } }
@keyframes is-twinkle { 0%,100% { opacity: 0; } 50% { opacity: .9; } }
@keyframes is-wave { from { transform: translateX(-12px); } to { transform: translateX(12px); } }
`;
