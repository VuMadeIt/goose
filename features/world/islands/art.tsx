"use client";
/**
 * Original 2.5D cozy island art (W1). Everything is hand-built SVG in the spec §4 sunset palette:
 * chunky earth cliffs, sandy rims, soft grass tops, puffy round trees, little homes, wooden bridges
 * and one small prop per shared interest. Decorative: aria-hidden; the caller labels the scene.
 */
import { Tree as NatureTree } from "../art/nature";
import type { ReactNode } from "react";
import type { StaticImageData } from "next/image";
import { SQUASH, propFor, type IslandSpot, type PropKind } from "./layout";
import propCode from "@/assets/world/islands/props/code.webp";
import propArt from "@/assets/world/islands/props/art.webp";
import propMusic from "@/assets/world/islands/props/music.webp";
import propBooks from "@/assets/world/islands/props/books.webp";
import propSport from "@/assets/world/islands/props/sport.webp";
import propFilm from "@/assets/world/islands/props/film.webp";
import propGarden from "@/assets/world/islands/props/garden.webp";
import propCooking from "@/assets/world/islands/props/cooking.webp";
import propGames from "@/assets/world/islands/props/games.webp";
import propPitch from "@/assets/world/islands/props/pitch.webp";
import propRunning from "@/assets/world/islands/props/running.webp";
import propBanner from "@/assets/world/islands/props/banner.webp";
import spriteMe from "@/assets/world/islands/me.webp";
import spriteFriendA from "@/assets/world/islands/friend-a.webp";
import spriteFriendB from "@/assets/world/islands/friend-b.webp";
import spriteFound from "@/assets/world/islands/found.webp";
import bridgeImg from "@/assets/world/islands/bridge.webp";
import plankImg from "@/assets/world/islands/plank.webp";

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

/** Painted island art; anchor (cx, cy) is the centre of the grass top, half its half-width (px). */
const SPRITES = {
  me: { img: spriteMe, cx: 279, cy: 317, half: 276, bottom: 521, smoke: { x: 348, y: 85 } },
  "friend-a": { img: spriteFriendA, cx: 239.5, cy: 228, half: 236.5, bottom: 412, smoke: { x: 308, y: 37 } },
  "friend-b": { img: spriteFriendB, cx: 239.5, cy: 263, half: 236.5, bottom: 451, smoke: { x: 257, y: 58 } },
  found: { img: spriteFound, cx: 239.5, cy: 217, half: 236.5, bottom: 402, smoke: null },
} as const;

function spriteFor(spot: IslandSpot) {
  if (spot.kind === "me") return SPRITES.me;
  if (spot.kind === "found") return SPRITES.found;
  return spot.seed < 0.5 ? SPRITES["friend-a"] : SPRITES["friend-b"];
}

/** One island, drawn around its own origin: painted island, props, signpost, name plate. */
export function Island({ spot, selected, researching, reduced, children }: IslandProps) {
  const { r, seed, kind } = spot;
  const found = kind === "found";
  // Someone Goose only guessed at (no evidence) stays faint; a real match is bright and glowing.
  const faint = found && !spot.strong;
  const art = spriteFor(spot);
  const k = r / art.half;
  const at = (p: { x: number; y: number }) => ({ x: (p.x - art.cx) * k, y: (p.y - art.cy) * k });
  const base = (art.bottom - art.cy) * k;
  const ry = r * SQUASH * 1.1;
  const depth = base - ry;
  const chimney = art.smoke && at(art.smoke);
  // Interests with a drawn prop show as objects; the rest share one signpost with stacked planks,
  // so labels never overlap each other or the neighbouring props.
  // Every interest is a one-word carved plank on one signpost (max two), so labels never overlap.
  const signs = [...new Set(spot.interests.map(signWord).filter((w): w is string => !!w))].slice(0, 2);
  const props = [...new Map(spot.interests.map((label) => [propFor(label), { kind: propFor(label), label }])).values()]
    .filter((p, _, all) => p.kind !== "banner" || all.length === 1)
    .slice(0, 2);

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
        <ellipse cx="0" cy={depth * 0.55} rx={r * 1.28} ry={r * 0.78} fill="none" stroke="#ffd98a" strokeWidth="4" strokeDasharray="2 10" strokeLinecap="round" opacity="0.95" className={reduced ? "" : "is-ring"} />
      )}
      {/* water shadow and lapping foam around the base */}
      <ellipse cx={r * 0.06} cy={depth + 6} rx={r * 1.12} ry={r * 0.6} fill="#2f5f6a" opacity="0.22" style={{ filter: "blur(6px)" }} />
      <g transform={`translate(0 ${depth - 2})`}><path d={blob(r * 1.02, seed + 0.07)} fill="none" stroke="#f7fbf8" strokeWidth="2.6" strokeOpacity="0.85" className={reduced ? "" : "is-ripple"} /></g>
      <g transform={`translate(0 ${depth + 3})`}><path d={blob(r * 1.1, seed + 0.19)} fill="none" stroke="#f7fbf8" strokeWidth="1.8" strokeOpacity="0.6" className={reduced ? "" : "is-ripple"} style={{ animationDelay: "-1.3s" }} /></g>
      <g transform={`translate(0 ${depth + 8})`}><path d={blob(r * 1.19, seed + 0.31)} fill="none" stroke="#f7fbf8" strokeWidth="1.3" strokeOpacity="0.4" className={reduced ? "" : "is-ripple"} style={{ animationDelay: "-2.6s" }} /></g>

      <g className={reduced ? "" : "is-bob"} style={{ animationDelay: `${-seed * 6}s` }}>
        <image href={art.img.src} x={-art.cx * k} y={-art.cy * k} width={art.img.width * k} height={art.img.height * k} />
        {chimney && <Smoke x={chimney.x} y={chimney.y} reduced={reduced} delay={seed * 4} />}
        {!found && Array.from({ length: kind === "me" ? 2 : seed > 0.45 ? 1 : 0 }, (_, i) => (
          <Butterfly key={i} x={(i ? -1 : 1) * r * (0.3 + seed * 0.2)} y={-r * SQUASH * (0.1 + i * 0.25)} color={["#f6c6cf", "#fff1c9", "#d9c2ec"][(i + Math.floor(seed * 3)) % 3]} delay={seed * 9 + i * 3} reduced={reduced} />
        ))}

        {props.map((p, i) => {
          const [px, py] = (kind === "me" ? PROP_SPOTS_ME : PROP_SPOTS)[i]!;
          return <Prop key={p.kind} kind={p.kind} label={p.label} x={px * r} y={py * r * SQUASH} size={r * 0.58} />;
        })}

        {signs.length > 0 && <Signpost x={kind === "me" ? -r * 0.42 : r * 0.22} y={r * SQUASH * 0.42} labels={signs} />}

        {children}
      </g>
      <NamePlate y={ry + depth * (kind === "me" ? 0.22 : 0.45)} label={spot.label} kind={kind} />
    </g>
  );
}

const SIGN_MAX = 11;
/** Interests that read best as one particular word on a sign. */
const SIGN_WORDS: Array<[RegExp, string]> = [
  [/basket/, "basketball"],
  [/film|photo/, "film"],
  [/software|coding|programm/, "software"],
  [/hackathon/, "hackathons"],
  [/pitch/, "pitching"],
  [/content|youtube|tiktok|vlog/, "content"],
  [/game design/, "design"],
  [/game/, "games"],
  [/build|tinker|maker/, "building"],
  [/startup|founder/, "startups"],
  [/run/, "running"],
  [/climb|boulder/, "climbing"],
  [/music|band|song/, "music"],
];
const FILLER = new Set(["club", "clubs", "pickup", "projects", "project", "creation", "competitions", "competition", "weird", "things", "stuff", "the", "and", "of", "a", "little"]);

/** One short word for a sign; null when the interest has no short form (it is left off the sign). */
export function signWord(label: string): string | null {
  const t = label.trim().toLowerCase();
  if (!t) return null;
  const mapped = SIGN_WORDS.find(([re]) => re.test(t))?.[1];
  if (mapped) return mapped;
  if (t.length <= SIGN_MAX) return t;
  const words = t.split(/\s+/).filter((w) => !FILLER.has(w));
  const pick = words.at(-1);
  return pick && pick.length <= SIGN_MAX ? pick : null;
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
  const heights = planks.map((lines) => Math.max(18, 8 + lines.length * 10.5));
  const h = 14 + heights.reduce((a, b) => a + b + 3, 0);
  const tops = heights.map((_, i) => -h + 3 + heights.slice(0, i).reduce((a, b) => a + b + 3, 0));
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(1.75)`}>
      <title>{labels.join(", ")}</title>
      <ellipse cx="2" cy="1" rx="12" ry="4" fill="#4f7d5a" opacity="0.25" />
      <rect x="-1.5" y={-h} width="3" height={h} rx="1" fill="#8f6a52" />
      {planks.map((lines, i) => {
        const w = Math.max(...lines.map((l) => l.length)) * 5.6 + 28;
        const ph = heights[i];
        const top = tops[i];
        const glyph = glyphFor(labels[i]);
        const textTop = top + ph / 2 - ((lines.length - 1) * 10.5) / 2 + 3.4;
        return (
          <g key={i}>
            <image href={plankImg.src} x="0" y={top - 0.5} width={w + 6} height={ph + 1} preserveAspectRatio="none" transform={i % 2 ? `translate(${w + 6} 0) scale(-1 1)` : undefined} />
            {/* carved symbol: dark groove with a light lower edge */}
            <g transform={`translate(12 ${top + ph / 2}) scale(0.95)`} fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d={glyph} stroke="#f3d3a8" strokeWidth="1.6" opacity="0.7" transform="translate(0.5 0.6)" />
              <path d={glyph} stroke="#5e3b26" strokeWidth="1.4" />
            </g>
            {lines.map((l, j) => (
              <text key={j} x="21" y={textTop + j * 10.5} fontSize="10" fontWeight="650" fill="#3f2a1c">
                {l}
              </text>
            ))}
          </g>
        );
      })}
    </g>
  );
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

/** Interest props sit on the open front grass, clear of the signpost (and the goose on your island). */
const PROP_SPOTS: Array<[number, number]> = [[-0.46, 0.34], [-0.12, 0.72]];
const PROP_SPOTS_ME: Array<[number, number]> = [[0.02, 0.66], [-0.72, 0.02]];

const PROP_IMG: Record<PropKind, StaticImageData> = {
  code: propCode, art: propArt, music: propMusic, books: propBooks, sport: propSport, film: propFilm,
  garden: propGarden, cooking: propCooking, games: propGames, pitch: propPitch, running: propRunning, banner: propBanner,
};

/** One painted prop per interest, anchored at its base. `label` becomes the tooltip. */
export function Prop({ kind, x, y, size, label }: { kind: PropKind; x: number; y: number; size: number; label?: string }) {
  const img = PROP_IMG[kind];
  const k = size / Math.max(img.width, img.height);
  const w = img.width * k, h = img.height * k;
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
      {label && <title>{label}</title>}
      <ellipse cx="0" cy="-1" rx={w * 0.42} ry={w * 0.1} fill="#4f6b45" opacity="0.28" style={{ filter: "blur(2px)" }} />
      <image href={img.src} x={-w / 2} y={-h} width={w} height={h} />
    </g>
  );
}

/**
 * A wooden plank bridge (built friendship), a narrow footbridge (someone you know elsewhere, e.g. an
 * Instagram mutual) or a glowing rope line (someone found, not connected).
 */
export function BridgeArt({ a, b, kind, reduced, active }: { a: { x: number; y: number }; b: { x: number; y: number }; kind: "built" | "possible" | "mutual"; reduced: boolean; active: boolean }) {
  // Nobody is connected until they reply: someone Goose found has no bridge yet.
  if (kind === "possible") return null;
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const h = kind === "mutual" ? 34 : 46;
  const tile = h * (bridgeImg.width / bridgeImg.height);
  const n = Math.ceil(len / tile);
  const id = `br-${Math.round(a.x)}-${Math.round(a.y)}-${Math.round(b.x)}-${Math.round(b.y)}`;
  return (
    <g transform={`translate(${a.x.toFixed(1)} ${a.y.toFixed(1)}) rotate(${deg.toFixed(2)})`} className={reduced ? "" : "is-reveal"}>
      <clipPath id={id}><rect x="0" y={-h} width={len} height={h * 2} /></clipPath>
      <rect x="4" y={h * 0.2} width={len - 8} height={h * 0.5} rx={h * 0.25} fill="#2f5f6a" opacity="0.28" style={{ filter: "blur(4px)" }} />
      {active && <rect x="0" y={-h * 0.6} width={len} height={h * 1.2} rx={h * 0.5} fill="#ffe2b0" opacity="0.45" style={{ filter: "blur(7px)" }} />}
      <g clipPath={`url(#${id})`} opacity={kind === "mutual" ? 0.85 : 1}>
        {Array.from({ length: n }, (_, i) => (
          <image key={i} href={bridgeImg.src} x={i * tile - 0.5} y={-h / 2} width={tile + 1} height={h} preserveAspectRatio="none" />
        ))}
      </g>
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
.is-ripple { animation: is-ripple 4s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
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
.is-bob { animation: is-bob 6s ease-in-out infinite; }
@keyframes is-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-2.5px); } }
.is-paused *, .is-paused { animation-play-state: paused !important; }
@keyframes is-sway { from { transform: rotate(-1.8deg); } to { transform: rotate(1.8deg); } }
@keyframes is-ripple { 0%,100% { opacity: .65; transform: scale(1); } 50% { opacity: 1; transform: scale(1.03); } }
@keyframes is-foam { 0%,100% { opacity: .25; } 50% { opacity: .6; } }
@keyframes is-pulse { 0%,100% { opacity: .55; transform: scale(.95); } 50% { opacity: 1; transform: scale(1.05); } }
@keyframes is-flow { to { stroke-dashoffset: -22; } }
@keyframes is-twinkle { 0%,100% { opacity: 0; } 50% { opacity: .9; } }
@keyframes is-wave { from { transform: translateX(-12px); } to { transform: translateX(12px); } }
`;
