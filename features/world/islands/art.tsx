"use client";
/**
 * Original 2.5D cozy island art (W1). Everything is hand-built SVG in the spec §4 sunset palette:
 * chunky earth cliffs, sandy rims, soft grass tops, puffy round trees, little homes, wooden bridges
 * and one small prop per shared interest. Decorative: aria-hidden; the caller labels the scene.
 */
import { Tree as NatureTree } from "../art/nature";
import type { ReactNode } from "react";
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

const HUT_COLORS = ["#eadccb", "#e3d3c4", "#e6dde8", "#dde3ea", "#efdcc5"];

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
  const ry = r * SQUASH * 1.1;
  const crackCount = Math.max(5, Math.round(r / 18));
  const cracks = Array.from({ length: crackCount }, (_, i) => {
    const a = Math.PI * (0.1 + (0.8 * (i + 0.5)) / crackCount);
    const rim = Math.sin(a) * ry;
    return { x: Math.cos(a) * r * 0.97, y0: rim + depth * (0.12 + rand() * 0.12), y1: rim + depth * (0.5 + rand() * 0.35), j: (rand() - 0.5) * 6 };
  });
  const tufts = Array.from({ length: 16 }, (_, i) => {
    const a = Math.PI * (0.04 + (0.92 * i) / 15);
    return { x: Math.cos(a) * r * 0.84, y: Math.sin(a) * r * 0.84 * SQUASH * 1.1 - 2, r: 3 + r * 0.03 + rand() * 2 };
  });
  const blades = Array.from({ length: Math.round(r / 12) }, () => {
    const a = rand() * Math.PI * 2;
    const k = 0.2 + rand() * 0.55;
    return { x: Math.cos(a) * r * k, y: Math.sin(a) * r * k * SQUASH };
  });
  // Interests with a drawn prop show as objects; the rest share one signpost with stacked planks,
  // so labels never overlap each other or the neighbouring props.
  const shown = spot.interests.slice(0, found ? 2 : 3);
  const props = shown.filter((t) => propFor(t) !== "banner").map((t) => ({ kind: propFor(t), label: t }));
  const signs = shown.filter((t) => propFor(t) === "banner").slice(0, 2);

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
      {/* a soft ring marks someone Goose found for you */}
      {found && spot.strong && (
        <ellipse cx="0" cy={depth * 0.35} rx={r * 1.28} ry={r * 0.78} fill="none" stroke="#ffd98a" strokeWidth="4" strokeDasharray="2 10" strokeLinecap="round" opacity="0.95" className={reduced ? "" : "is-ring"} />
      )}
      <g filter="url(#is-watercolor)">
      {/* water shadow and foam */}
      <ellipse cx="4" cy={depth + 10} rx={r * 1.12} ry={r * 0.6} fill="#2f5f6a" opacity="0.22" />
      <path d={blob(r * 1.1, seed + 0.07)} transform={`translate(0 ${depth + 2})`} fill="none" stroke="#f7fbf8" strokeWidth="2.5" opacity="0.5" className={reduced ? "" : "is-foam"} />
      {/* cliff: the top shape extruded down, sandstone darkening with depth */}
      {Array.from({ length: Math.ceil(depth / 4) + 1 }, (_, i) => {
        const y = depth - i * 4;
        const t = i / Math.ceil(depth / 4);
        return <path key={i} d={top} transform={`translate(0 ${Math.max(0, y)})`} fill={found ? mix("#8a81a3", "#b9b0cc", t) : mix("#b58459", "#efd09f", t)} />;
      })}
      {/* the sun is to the right: the left of the cliff falls into soft shade */}
      <path d={top} transform={`translate(0 ${depth})`} fill="url(#is-cliff-shade)" />
      <path d={top} transform={`translate(0 ${depth * 0.5})`} fill="url(#is-cliff-shade)" opacity="0.7" />
      {/* rock strata and cracks on the front face */}
      {[0.32, 0.58, 0.84].map((k, i) => (
        <path key={k} d={top} transform={`translate(0 ${(depth * k).toFixed(1)}) scale(0.985)`} fill="none" stroke={found ? "#7d7496" : "#9b6d48"} strokeWidth={1.8 - i * 0.3} strokeDasharray={`${22 + i * 9} 8 ${10 + i * 4} 5`} strokeLinecap="round" opacity="0.32" />
      ))}
      {cracks.map((c, i) => (
        <path key={i} d={`M ${c.x.toFixed(1)} ${c.y0.toFixed(1)} q ${c.j.toFixed(1)} ${((c.y1 - c.y0) / 2).toFixed(1)} 0 ${(c.y1 - c.y0).toFixed(1)}`} stroke={found ? "#766d90" : "#8f6342"} strokeWidth="1.4" fill="none" strokeLinecap="round" opacity="0.42" />
      ))}
      {cracks.filter((_, i) => i % 2).map((c, i) => (
        <path key={i} d={`M ${(c.x + 4).toFixed(1)} ${(c.y0 + 2).toFixed(1)} q 8 -2 14 1`} stroke="#fff0d6" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.45" />
      ))}
      {/* sandy rim, grass top, sunlit highlight */}
      <path d={top} fill={found ? "#ece3ef" : "#f3dfc1"} />
      {/* grass tufts spill over the sandy rim */}
      {tufts.map((t, i) => <circle key={i} cx={t.x.toFixed(1)} cy={t.y.toFixed(1)} r={t.r.toFixed(1)} fill={found ? "#9fb39c" : "#86b25c"} />)}
      <path d={grass} transform="translate(0 -3)" fill={grassFill} />
      {blades.map((b, i) => <path key={i} d={`M ${b.x.toFixed(1)} ${b.y.toFixed(1)} l 1.6 -4.5 l 1.6 4.5 m 1.5 0 l 1.4 -3.4`} stroke={found ? "#93a98f" : "#6f9c4f"} strokeWidth="1.2" fill="none" strokeLinecap="round" opacity="0.7" />)}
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

      </g>

      {kind === "me" && <Cottage x={-8} y={-r * 0.12}><Smoke x={26} y={-82} reduced={reduced} /></Cottage>}
      {(kind === "friend" || kind === "mutual") && <Hut x={-r * 0.12} y={-r * 0.14} color={HUT_COLORS[Math.floor(seed * HUT_COLORS.length)]} reduced={reduced} seed={seed} />}
      {!found && Array.from({ length: kind === "me" ? 2 : seed > 0.45 ? 1 : 0 }, (_, i) => (
        <Butterfly key={i} x={(i ? -1 : 1) * r * (0.3 + seed * 0.2)} y={-r * SQUASH * (0.1 + i * 0.25)} color={["#f6c6cf", "#fff1c9", "#d9c2ec"][(i + Math.floor(seed * 3)) % 3]} delay={seed * 9 + i * 3} reduced={reduced} />
      ))}
      {found && <Lantern x={-r * 0.05} y={-r * 0.1} lit={!!spot.strong} reduced={reduced} />}

      {props.map((p, i) => {
        const n = props.length;
        const x = (i - (n - 1) / 2) * Math.min(48, r * 0.42) + (signs.length ? -r * 0.22 : r * 0.12);
        const y = r * SQUASH * 0.42 + (i % 2) * 6;
        return <Prop key={`${p.label}-${i}`} kind={p.kind} x={x} y={y} label={p.label} />;
      })}
      {signs.length > 0 && <Signpost x={props.length ? r * 0.3 : r * 0.05} y={r * SQUASH * 0.5} labels={signs} />}

      {children}
      <NamePlate y={ry + depth * 0.32} label={spot.label} kind={kind} />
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
function Signpost({ x, y, labels }: { x: number; y: number; labels: string[] }) {
  const planks = labels.map((l) => wrap(l));
  const heights = planks.map((lines) => Math.max(14, 6 + lines.length * 8.5));
  const h = 14 + heights.reduce((a, b) => a + b + 3, 0);
  const tops = heights.map((_, i) => -h + 3 + heights.slice(0, i).reduce((a, b) => a + b + 3, 0));
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
      <title>{labels.join(", ")}</title>
      <ellipse cx="2" cy="1" rx="12" ry="4" fill="#4f7d5a" opacity="0.25" />
      <rect x="-1.5" y={-h} width="3" height={h} rx="1" fill="#8f6a52" />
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

function mix(a: string, b: string, t: number) {
  const pa = a.match(/\w\w/g)!.map((h) => parseInt(h, 16));
  const pb = b.match(/\w\w/g)!.map((h) => parseInt(h, 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(",")})`;
}

function NamePlate({ y, label, kind }: { y: number; label: string; kind: IslandSpot["kind"] }) {
  const short = label.length > 30 ? `${label.slice(0, 29)}…` : label;
  const text = kind === "me" ? `${short} (you)` : short;
  const fs = kind === "me" ? 21 : kind === "found" ? 18 : 19;
  const w = Math.max(86, text.length * fs * 0.5 + 36);
  const fill = kind === "found" ? "#f4eef8" : "#fffaf0";
  // A cut-paper tag: a darker sheet offset below, then the cream tag with a thin edge.
  return (
    <g transform={`translate(0 ${y})`}>
      <rect x={-w / 2 + 1.5} y={-fs * 0.85 + 3} width={w} height={fs * 1.7} rx={fs * 0.6} fill={kind === "found" ? "#a99cc4" : "#8f6a4a"} opacity="0.45" />
      <rect x={-w / 2} y={-fs * 0.85} width={w} height={fs * 1.7} rx={fs * 0.6} fill={fill} stroke={kind === "found" ? "#cbbfe0" : "#d8c09a"} strokeWidth="1.3" />
      <text y={fs * 0.34} textAnchor="middle" fontSize={fs} className="font-display" fill="var(--ui-ink)" style={{ letterSpacing: 0.2 }}>
        {text}
      </text>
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

/** Your home: a small cottage with a warm window. */
function Cottage({ x, y, children }: { x: number; y: number; children?: ReactNode }) {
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
      {children}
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

/** A friend's place: a small white cottage with a roof in their own color. */
function Hut({ x, y, color, reduced, seed }: { x: number; y: number; color: string; reduced: boolean; seed: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="6" cy="2" rx="36" ry="9" fill="#4f7d5a" opacity="0.25" />
      <path d="M 12 0 L 28 -7 L 28 -31 L 12 -25 Z" fill="#e8dccd" />
      <rect x="-20" y="-27" width="32" height="27" rx="2" fill="#fcf5ea" />
      <path d="M -25 -25 L -4 -48 L 17 -25 Z" fill={color} stroke="#b39a83" strokeWidth="1" strokeLinejoin="round" />
      <path d="M -4 -48 L 12 -54 L 33 -31 L 17 -25 Z" fill={color} />
      <path d="M -4 -48 L 12 -54 L 33 -31 L 17 -25 Z" fill="#3a2a40" opacity="0.14" />
      <path d="M -25 -25 L -4 -48 L 17 -25" stroke="#fff6ea" strokeWidth="1.6" fill="none" opacity="0.5" strokeLinejoin="round" />
      <rect x="18" y="-58" width="6" height="11" rx="1.5" fill="#b07e66" />
      <Smoke x={21} y={-60} reduced={reduced} delay={seed * 4} />
      <path d="M -12 0 V -11 A 5.5 5.5 0 0 1 -1 -11 V 0 Z" fill="#a97f62" />
      <rect x="3" y="-19" width="7" height="7" rx="1.5" fill="#ffd9a0" />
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
        <g className={reduced ? "" : "is-reveal"}>
          <path d={curve(0, 0)} stroke={active ? "#ffcf8a" : "#f7c39b"} strokeWidth="4" fill="none" strokeDasharray="1 12" strokeLinecap="round" className={reduced ? "" : "is-flow"} />
        </g>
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

  const planks = Math.max(6, Math.floor(len / 13));
  const half = 14;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const posts = [0.03, 0.27, 0.5, 0.73, 0.97];
  return (
    <g>
      <path d={curve(5, 14)} stroke="#2f5f6a" strokeWidth={half * 1.9} fill="none" opacity="0.2" strokeLinecap="round" />
      {/* under-beams */}
      <path d={curve(nx * (half - 2), ny * (half - 2) + 3)} stroke="#6e4a33" strokeWidth="4.5" fill="none" />
      <path d={curve(-nx * (half - 2), -ny * (half - 2) + 3)} stroke="#6e4a33" strokeWidth="4.5" fill="none" />
      {Array.from({ length: planks }, (_, i) => {
        const p = at((i + 0.5) / planks);
        const tone = ["#b9835a", "#a8744e", "#c08d62"][i % 3];
        return (
          <g key={i} transform={`rotate(${angle} ${p.x} ${p.y})`}>
            <rect x={p.x - 4.5} y={p.y - half + 2} width="9" height={half * 2} rx="1.5" fill="#5f3f2b" opacity="0.5" />
            <rect x={p.x - 4.5} y={p.y - half} width="9" height={half * 2} rx="1.5" fill={tone} stroke="#7d5438" strokeWidth="0.8" />
            <path d={`M ${p.x - 2} ${p.y - half + 4} V ${p.y + half - 4}`} stroke="#d9a77a" strokeWidth="1" opacity="0.6" />
          </g>
        );
      })}
      {/* rope rails sagging between posts */}
      {[1, -1].map((side) => {
        const top = posts.map((t) => { const p = at(t); return { x: p.x + nx * half * side, y: p.y + ny * half * side - 15 }; });
        return (
          <g key={side}>
            {top.slice(1).map((q, i) => {
              const o = top[i]!;
              return <path key={i} d={`M ${o.x} ${o.y} Q ${(o.x + q.x) / 2} ${(o.y + q.y) / 2 + 6} ${q.x} ${q.y}`} stroke="#e6d2b0" strokeWidth="2.4" fill="none" strokeLinecap="round" />;
            })}
            {top.map((q, i) => <rect key={i} x={q.x - 2.2} y={q.y - 2} width="4.4" height="19" rx="2" fill="#6e4a33" />)}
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
.is-paused *, .is-paused { animation-play-state: paused !important; }
@keyframes is-sway { from { transform: rotate(-1.8deg); } to { transform: rotate(1.8deg); } }
@keyframes is-foam { 0%,100% { opacity: .25; } 50% { opacity: .6; } }
@keyframes is-pulse { 0%,100% { opacity: .55; transform: scale(.95); } 50% { opacity: 1; transform: scale(1.05); } }
@keyframes is-flow { to { stroke-dashoffset: -22; } }
@keyframes is-twinkle { 0%,100% { opacity: 0; } 50% { opacity: .9; } }
@keyframes is-wave { from { transform: translateX(-12px); } to { transform: translateX(12px); } }
`;
