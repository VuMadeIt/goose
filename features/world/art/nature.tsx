/**
 * Hand-drawn nature for the lake and islands (W1): soft rounded clouds, a flat glowing sunset sun and
 * round three-tone trees, in the cozy-game spirit (soft shading, no outlines). Original art: no
 * copied game assets. Pure SVG, deterministic per seed, animations are CSS (paused with the scene).
 */
import { rng } from "../islands/art";

/** Gradients and filters shared by the pieces below. Render once per <svg>. */
export function NatureDefs() {
  return (
    <defs>
      <radialGradient id="nt-sun-halo">
        <stop offset="0" stopColor="#ffe9c8" stopOpacity="0.5" />
        <stop offset="0.5" stopColor="#ffd3ad" stopOpacity="0.16" />
        <stop offset="1" stopColor="#ffc9a3" stopOpacity="0" />
      </radialGradient>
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

/** One puff of a cloud: centre and radius. */
type Puff = { x: number; y: number; r: number };

/** The cloud's outline as circles: a humped top row and a smaller row that rounds off the belly. */
function puffsFor(w: number, seed: number): Puff[] {
  const rand = rng(seed);
  const n = 5 + Math.floor(rand() * 2);
  const puffs: Puff[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    // Tallest a little left of centre, tapering to both ends.
    const hump = Math.sin(Math.PI * (0.08 + t * 0.84));
    const r = w * (0.07 + hump * 0.13 + rand() * 0.03);
    puffs.push({ x: -w * 0.4 + w * 0.8 * t + (rand() - 0.5) * w * 0.04, y: -w * 0.1 - hump * w * 0.1 + (rand() - 0.5) * w * 0.03, r });
  }
  const m = 4 + Math.floor(rand() * 2);
  for (let i = 0; i < m; i++) {
    const t = i / (m - 1);
    puffs.push({ x: -w * 0.28 + w * 0.56 * t + (rand() - 0.5) * w * 0.03, y: -w * 0.065, r: w * (0.065 + rand() * 0.02) });
  }
  return puffs;
}

/**
 * A soft, rounded cloud in two flat tones: a cool rosy underside and a creamy top that sits a
 * little higher, so the shade shows as a crescent along the round bottom. Width `w`, resting on y = 0.
 */
export function Cloud({ w = 260, seed = 0.3, tint = "sunset" }: { w?: number; seed?: number; tint?: "sunset" | "day" }) {
  // rounded so server and browser render identical numbers (trig can differ in the last digit)
  const puffs = puffsFor(w, seed).map((p) => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, r: Math.round(p.r * 100) / 100 }));
  const c = tint === "sunset" ? { shade: "#dcaeb8", body: "#f9d3b8", top: "#fff0de" } : { shade: "#d5e2ee", body: "#eef4f9", top: "#ffffff" };
  const lift = w * 0.03;
  const silhouette = (dy: number, k: number) => (
    <>
      {puffs.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y - dy} r={p.r * k} />
      ))}
      <ellipse cx="0" cy={-w * 0.1 - dy} rx={w * 0.3 * k} ry={w * 0.055} />
    </>
  );
  return (
    <g>
      <g fill={c.shade}>{silhouette(0, 1)}</g>
      <g fill={c.body}>{silhouette(lift, 0.97)}</g>
      {/* lit tops of the biggest puffs */}
      <g fill={c.top}>
        {puffs
          .slice(0, puffs.length - 4)
          .filter((p) => p.r > w * 0.13)
          .map((p, i) => (
            <circle key={i} cx={p.x - p.r * 0.12} cy={p.y - lift - p.r * 0.2} r={p.r * 0.72} />
          ))}
      </g>
    </g>
  );
}

/** The low sunset sun: a creamy disc inside a few flat, soft glow rings. Centred on (0, 0). */
export function Sun({ r = 56, reduced = false }: { r?: number; reduced?: boolean }) {
  return (
    <g>
      <circle r={r * 4} fill="url(#nt-sun-halo)" />
      <circle r={r * 2.1} fill="#ffe7c8" opacity="0.22" className={reduced ? "" : "nt-breathe"} />
      <circle r={r * 1.5} fill="#ffefd8" opacity="0.4" />
      <circle r={r} fill="#fff6e6" />
      <circle cx={-r * 0.28} cy={-r * 0.3} r={r * 0.5} fill="#fffcf6" opacity="0.7" />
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
.nt-breathe { animation: nt-breathe 6s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
.nt-sway { animation: nt-sway 5.5s ease-in-out infinite alternate; }
@keyframes nt-breathe { 0%,100% { transform: scale(1); } 50% { transform: scale(1.06); } }
@keyframes nt-sway { from { transform: rotate(-1.6deg); } to { transform: rotate(1.6deg); } }
`;
