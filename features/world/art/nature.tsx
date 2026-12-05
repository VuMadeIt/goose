/**
 * Hand-drawn nature for the lake and islands (W1): puffy layered clouds, a glowing sunset sun and
 * round three-tone trees, in the cozy-game spirit (soft shading, no outlines). Original art: no
 * copied game assets. Pure SVG, deterministic per seed, animations are CSS (paused with the scene).
 */
import { rng } from "../islands/art";

/** Gradients and filters shared by the pieces below. Render once per <svg>. */
export function NatureDefs() {
  return (
    <defs>
      <radialGradient id="nt-sun-core" cx="0.42" cy="0.4" r="0.65">
        <stop offset="0" stopColor="#fffdf3" />
        <stop offset="0.55" stopColor="#fff1cf" />
        <stop offset="1" stopColor="#ffd59a" />
      </radialGradient>
      <radialGradient id="nt-sun-halo">
        <stop offset="0" stopColor="#fff3d6" stopOpacity="0.9" />
        <stop offset="0.18" stopColor="#ffe0b0" stopOpacity="0.55" />
        <stop offset="0.45" stopColor="#ffc9a3" stopOpacity="0.22" />
        <stop offset="1" stopColor="#ffc9a3" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="nt-ray" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#fff4dc" stopOpacity="0.55" />
        <stop offset="1" stopColor="#fff4dc" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="nt-trunk" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#9b6f55" />
        <stop offset="0.55" stopColor="#8a5f48" />
        <stop offset="1" stopColor="#6f4a39" />
      </linearGradient>
      <filter id="nt-soft" x="-10%" y="-10%" width="120%" height="120%">
        <feGaussianBlur stdDeviation="0.8" />
      </filter>
    </defs>
  );
}

/** One puff of a cloud: centre and radius, relative to the cloud's own size. */
type Puff = { x: number; y: number; r: number };

function puffsFor(w: number, seed: number): Puff[] {
  const rand = rng(seed);
  const n = 5 + Math.floor(rand() * 2);
  const puffs: Puff[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    // Tallest in the middle-left, like a cumulus catching the light.
    const hump = Math.sin(Math.PI * Math.min(1, t * 1.12));
    const r = w * (0.11 + hump * 0.12 + rand() * 0.04);
    puffs.push({ x: -w / 2 + w * (0.1 + t * 0.8) + (rand() - 0.5) * w * 0.05, y: -r * 0.55 - hump * w * 0.05, r });
  }
  return puffs;
}

/**
 * A cumulus cloud: flat sunset-tinted underside, a warm mid layer and a creamy lit top,
 * with a few highlight puffs. Width `w`, sitting on y = 0.
 */
export function Cloud({ w = 260, seed = 0.3, tint = "sunset" }: { w?: number; seed?: number; tint?: "sunset" | "day" }) {
  const puffs = puffsFor(w, seed);
  const id = `nt-cl-${Math.round(seed * 1e6)}-${w}`;
  const c = tint === "sunset" ? { base: "#e3bccb", mid: "#f6dcdc", top: "#fff6ee", spec: "#ffffff" } : { base: "#cfdcea", mid: "#e9f1f7", top: "#ffffff", spec: "#ffffff" };
  const shape = (dy: number, k: number, dx = 0) =>
    puffs.map((p, i) => <circle key={i} cx={p.x + dx * p.r} cy={p.y + dy * p.r} r={p.r * k} />);
  return (
    <g>
      <clipPath id={id}>
        <rect x={-w} y={-w} width={w * 2} height={w} />
      </clipPath>
      {/* soft shadow on the sky under the cloud */}
      <ellipse cx="0" cy="4" rx={w * 0.46} ry={w * 0.035} fill={c.base} opacity="0.35" />
      <g clipPath={`url(#${id})`}>
        <g fill={c.base}>
          {shape(0, 1)}
          <rect x={-w * 0.42} y={-w * 0.12} width={w * 0.84} height={w * 0.12} rx={w * 0.05} />
        </g>
        <g fill={c.mid}>{shape(-0.16, 0.9, -0.04)}</g>
        <g fill={c.top}>{shape(-0.32, 0.68, -0.1)}</g>
        <g fill={c.spec} opacity="0.85">
          {puffs.slice(1, 4).map((p, i) => (
            <circle key={i} cx={p.x - p.r * 0.32} cy={p.y - p.r * 0.48} r={p.r * 0.2} />
          ))}
        </g>
        {/* warm rim light from the low sun */}
        <g fill="none" stroke="#ffe6c9" strokeWidth={Math.max(1.5, w * 0.008)} opacity="0.7">
          {puffs.map((p, i) => (
            <path key={i} d={`M ${p.x + p.r * 0.2} ${p.y - p.r * 0.98} A ${p.r} ${p.r} 0 0 1 ${p.x + p.r * 0.95} ${p.y - p.r * 0.3}`} />
          ))}
        </g>
      </g>
    </g>
  );
}

/** The low sunset sun: layered halo, a creamy disc, slow soft rays. Centred on (0, 0). */
export function Sun({ r = 56, reduced = false }: { r?: number; reduced?: boolean }) {
  return (
    <g>
      <circle r={r * 6} fill="url(#nt-sun-halo)" />
      <g className={reduced ? "" : "nt-rays"}>
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d={`M 0 ${-r * 0.18} L ${r * 4.2} ${-r * 0.55} L ${r * 4.2} ${r * 0.55} L 0 ${r * 0.18} Z`} fill="url(#nt-ray)" opacity={i % 2 ? 0.35 : 0.6} transform={`rotate(${i * 30})`} />
        ))}
      </g>
      <circle r={r * 1.35} fill="#fff2d6" opacity="0.5" className={reduced ? "" : "nt-breathe"} />
      <circle r={r} fill="url(#nt-sun-core)" />
      {/* a thin band of haze across the lower disc */}
      <rect x={-r * 1.1} y={r * 0.32} width={r * 2.2} height={r * 0.12} rx={r * 0.06} fill="#ffd2b8" opacity="0.55" />
      <rect x={-r * 0.8} y={r * 0.58} width={r * 1.6} height={r * 0.08} rx={r * 0.04} fill="#ffcdb3" opacity="0.45" />
    </g>
  );
}

const LEAF = {
  green: { dark: "#4f8a57", mid: "#6fa964", light: "#97c97a", spec: "#c4e39a" },
  sage: { dark: "#5f8f6c", mid: "#7fae7f", light: "#a5cc98", spec: "#d3e8b9" },
  blossom: { dark: "#d68ea4", mid: "#eeaebf", light: "#f8cad5", spec: "#fff0f3" },
} as const;

/**
 * A round, chunky tree: tapered trunk, a canopy of overlapping blobs in three tones lit from the
 * upper left, little highlight speckles and optional fruit. Sits on (0, 0); scale with `s`.
 */
export function Tree({ s = 1, seed = 0.5, kind = "green", fruit = false, reduced = false, delay = 0 }: { s?: number; seed?: number; kind?: keyof typeof LEAF; fruit?: boolean; reduced?: boolean; delay?: number }) {
  const rand = rng(seed);
  const c = LEAF[kind];
  const R = 30;
  const blobs = [
    { x: 0, y: -62, r: R },
    { x: -20, y: -52, r: R * 0.72 },
    { x: 21, y: -50, r: R * 0.7 },
    { x: -9, y: -80, r: R * 0.62 },
    { x: 12, y: -78, r: R * 0.58 },
  ].map((b) => ({ ...b, x: b.x + (rand() - 0.5) * 4, y: b.y + (rand() - 0.5) * 4 }));
  const fruits = fruit ? [0, 1, 2].map(() => ({ x: (rand() - 0.5) * 40, y: -50 - rand() * 30 })) : [];
  return (
    <g transform={`scale(${s})`}>
      <ellipse cx="3" cy="2" rx="26" ry="6" fill="#2f5f4a" opacity="0.22" />
      <path d="M -6 0 Q -5 -20 -3 -40 L 3 -40 Q 5 -20 7 0 Q 0 3 -6 0 Z" fill="url(#nt-trunk)" />
      <path d="M -3 -26 Q -12 -32 -16 -40" stroke="#8a5f48" strokeWidth="3" fill="none" strokeLinecap="round" />
      <g className={reduced ? "" : "nt-sway"} style={{ animationDelay: `${-delay * 1.3}s`, transformOrigin: "0px -36px" }}>
        <g fill={c.dark}>
          {blobs.map((b, i) => (
            <circle key={i} cx={b.x} cy={b.y} r={b.r} />
          ))}
        </g>
        <g fill={c.mid}>
          {blobs.map((b, i) => (
            <circle key={i} cx={b.x - b.r * 0.12} cy={b.y - b.r * 0.14} r={b.r * 0.82} />
          ))}
        </g>
        <g fill={c.light}>
          {blobs.slice(0, 4).map((b, i) => (
            <circle key={i} cx={b.x - b.r * 0.3} cy={b.y - b.r * 0.34} r={b.r * 0.46} />
          ))}
        </g>
        <g fill={c.spec} opacity="0.9">
          {blobs.slice(0, 4).map((b, i) => (
            <ellipse key={i} cx={b.x - b.r * 0.42} cy={b.y - b.r * 0.5} rx={b.r * 0.14} ry={b.r * 0.09} transform={`rotate(-30 ${b.x - b.r * 0.42} ${b.y - b.r * 0.5})`} />
          ))}
        </g>
        {fruits.map((f, i) => (
          <g key={i}>
            <circle cx={f.x} cy={f.y} r="4.6" fill="#f08a6c" />
            <circle cx={f.x - 1.4} cy={f.y - 1.6} r="1.4" fill="#ffd2bf" />
          </g>
        ))}
      </g>
    </g>
  );
}

export const NATURE_CSS = `
.nt-rays { animation: nt-rays 90s linear infinite; transform-box: fill-box; transform-origin: center; }
.nt-breathe { animation: nt-breathe 6s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
.nt-sway { animation: nt-sway 5.5s ease-in-out infinite alternate; }
@keyframes nt-rays { to { transform: rotate(360deg); } }
@keyframes nt-breathe { 0%,100% { transform: scale(1); opacity: .45; } 50% { transform: scale(1.08); opacity: .65; } }
@keyframes nt-sway { from { transform: rotate(-1.6deg); } to { transform: rotate(1.6deg); } }
`;
