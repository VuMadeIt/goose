"use client";
/**
 * The quiet lake (W1, spec §3–4). Original layered SVG: lavender sky, apricot horizon, sun bloom,
 * hazy research islands, teal water with a reflection strip, a grassy shore, dock and reeds.
 * Decoration is aria-hidden; state is announced through an HTML live region by the caller.
 */
import { animate } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AMBIENCE_CSS, Clouds, Flock } from "./Ambience";
import { Cloud, NATURE_CSS, NatureDefs, Sun, Tree as NatureTree } from "./art/nature";
import { clipMs, HOME_SWIM_END, homePath, isStanding, OFF_DOCK_END, onDock, randomWaterSpot, restingSpot, roamPath, roamSeconds, SPOTS, waterSpot, type Spot } from "./choreography";
import { Goose } from "./Goose";
import type { Island, SceneState } from "./sceneMachine";

type Props = {
  scene: SceneState;
  reduced: boolean;
  onEnvelope: () => void;
  onRippleDone: (bottleId: string) => void;
  /** Playful taps on the scene (decoration only; never changes app state). */
  onPoke?: (what: "goose" | "water" | "flock" | "cloud") => void;
};

const ISLAND_SPOTS = [
  { x: 770, y: 476, w: 120 },
  { x: 1010, y: 472, w: 150 },
  { x: 1340, y: 478, w: 130 },
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const bez = (a: number, c: number, b: number, t: number) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** Position along the clip for progress p in [0,1]. */
function pathFor(mode: SceneState["mode"], from: Spot): ((p: number) => Spot) | null {
  if (mode === "departing") {
    const { dockEdge, nearWater, midLake, horizon } = SPOTS;
    return (p) => {
      if (p < 0.28) {
        const t = ease(p / 0.28);
        return { x: lerp(from.x, dockEdge.x, t), y: lerp(from.y, dockEdge.y, t), scale: lerp(from.scale, dockEdge.scale, t) };
      }
      if (p < 0.4) {
        // a little hop off the dock into the water
        const t = (p - 0.28) / 0.12;
        return { x: lerp(dockEdge.x, nearWater.x, t), y: lerp(dockEdge.y, nearWater.y, t) - Math.sin(t * Math.PI) * 26, scale: lerp(dockEdge.scale, nearWater.scale, t) };
      }
      const t = ease((p - 0.4) / 0.6);
      return { x: bez(nearWater.x, midLake.x, horizon.x, t), y: bez(nearWater.y, midLake.y + 60, horizon.y, t), scale: lerp(nearWater.scale, horizon.scale, t * t * (3 - 2 * t)) };
    };
  }
  if (mode === "returning") {
    // From wherever the goose is (usually the horizon) along a smooth curve to the dock.
    const { midLake, nearWater } = SPOTS;
    return (p) => {
      const t = ease(p);
      return { x: bez(from.x, midLake.x - 40, nearWater.x, t), y: bez(from.y, midLake.y + 80, nearWater.y, t), scale: lerp(from.scale, nearWater.scale, t * t) };
    };
  }
  return null;
}

/** Narrow screens keep the goose and dock in frame instead of cropping to the lake's center. */
function useViewBox(ref: React.RefObject<SVGSVGElement | null>) {
  const [viewBox, setViewBox] = useState("0 0 1600 900");
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const aspect = width / height;
      if (aspect >= 1.5) return setViewBox("0 0 1600 900");
      const w = Math.max(480, 900 * aspect);
      const x = Math.min(1600 - w, Math.max(0, 570 - w / 2));
      setViewBox(`${x.toFixed(0)} 0 ${w.toFixed(0)} 900`);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return viewBox;
}

/** Honks the goose may say when tapped. */
const HONKS = ["Honk!", "Honk honk!", "Hm?", "Honk."];

export function LakeScene({ scene, reduced, onEnvelope, onRippleDone, onPoke }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const viewBox = useViewBox(svgRef);
  // On narrow screens the frame follows the dock, so the sun moves in to stay on screen.
  const [vbX, , vbW] = viewBox.split(" ").map(Number);
  const sunX = Math.min(1080, Math.round(vbX! + vbW! * 0.78));
  const gooseRef = useRef<SVGGElement>(null);
  const pos = useRef<Spot>(SPOTS.dock);
  const [facing, setFacing] = useState<1 | -1>(1);
  const [swimming, setSwimming] = useState(false);
  const [moving, setMoving] = useState(false);
  const [hidden, setHidden] = useState(false);
  const { mode, instant } = scene;
  const [taps, setTaps] = useState<Array<{ id: number; x: number; y: number }>>([]);
  const [honk, setHonk] = useState<{ id: number; text: string } | null>(null);
  const tapId = useRef(0);
  /** Where the idle goose is paddling to (decoration only; any real mode change cancels it). */
  const [roam, setRoam] = useState<{ id: number; to: Spot | "dock" } | null>(null);
  const place = useCallback((s: Spot) => {
    pos.current = s;
    gooseRef.current?.setAttribute("transform", `translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) scale(${s.scale.toFixed(3)})`);
  }, []);

  function tapWater(e: React.MouseEvent<SVGElement>) {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const id = ++tapId.current;
    setTaps((t) => [...t.slice(-5), { id, x: p.x, y: p.y }]);
    setTimeout(() => setTaps((t) => t.filter((r) => r.id !== id)), 1900);
    // An idle goose paddles over to see what the fuss is about.
    if (mode === "idle") setRoam({ id, to: waterSpot(p.x, p.y) });
    onPoke?.("water");
  }

  function tapGoose() {
    if (mode === "delivering") return onEnvelope();
    const id = ++tapId.current;
    setHonk({ id, text: HONKS[id % HONKS.length] });
    setTimeout(() => setHonk((h) => (h?.id === id ? null : h)), 1300);
    onPoke?.("goose");
  }

  // Move the goose. Transforms are written straight to the DOM: no re-render per frame.
  useEffect(() => {
    const apply = place;
    const from = { ...pos.current };
    const target = restingSpot(mode);
    // Coming home to the dock from the water (after roaming or a trip): swim, hop up, walk.
    const swimHome = !instant && !reduced && target === SPOTS.dock && !onDock(from);
    const path = pathFor(mode, from) ?? (swimHome ? homePath(from) : null);
    // Replayed history (reloads, reconnects) appears in place; only live events travel.
    const still = instant || reduced;
    const duration = still ? 0 : swimHome ? roamSeconds(from, target) : path ? (clipMs(mode, reduced) ?? 0) / 1000 : Math.min(3.6, Math.hypot(target.x - from.x, target.y - from.y) / 220);
    const end = swimHome ? target : path && !instant ? path(1) : path ? (mode === "departing" ? SPOTS.horizon : SPOTS.nearWater) : target;
    const timers: ReturnType<typeof setTimeout>[] = [];
    // Defer state updates out of the effect body (react-hooks/set-state-in-effect).
    timers.push(setTimeout(() => {
      setFacing(mode === "departing" ? 1 : end.x < from.x - 4 ? -1 : mode === "idle" || mode === "listening" || mode === "preparing" ? 1 : facingFor(mode));
      setSwimming(mode === "departing" ? false : swimHome || !isStanding(mode));
      setMoving(duration > 0);
      setRoam(null);
    }, 0));
    if (swimHome) timers.push(setTimeout(() => setSwimming(false), (duration * 1000 * HOME_SWIM_END) | 0));
    if (mode === "departing") timers.push(setTimeout(() => setSwimming(true), (duration * 1000 * 0.33) | 0));
    if (duration === 0) {
      apply(end);
      return () => timers.forEach(clearTimeout);
    }
    const controls = animate(0, 1, {
      duration,
      ease: "linear",
      onUpdate: (p) => apply(path ? path(p) : { x: lerp(from.x, target.x, ease(p)), y: lerp(from.y, target.y, ease(p)), scale: lerp(from.scale, target.scale, ease(p)) }),
      onComplete: () => {
        setMoving(false);
        if (mode === "idle" || mode === "listening" || mode === "preparing") setFacing(1);
      },
    });
    return () => {
      controls.stop();
      timers.forEach(clearTimeout);
    };
  }, [mode, reduced, instant, place]);

  // Roaming: only while idle. The next real mode change stops it and brings the goose home.
  useEffect(() => {
    if (!roam || mode !== "idle") return;
    const from = { ...pos.current };
    const home = roam.to === "dock";
    const to = home ? SPOTS.dock : (roam.to as Spot);
    if (home && onDock(from)) return;
    const path = home ? homePath(from) : roamPath(from, to);
    const duration = reduced ? 0 : roamSeconds(from, to);
    const startsOnDock = onDock(from);
    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(setTimeout(() => {
      setFacing(to.x < from.x - 4 ? -1 : 1);
      setSwimming(home || !startsOnDock);
      setMoving(duration > 0);
    }, 0));
    if (!home && startsOnDock) timers.push(setTimeout(() => setSwimming(true), (duration * 1000 * OFF_DOCK_END) | 0));
    if (home) timers.push(setTimeout(() => setSwimming(false), (duration * 1000 * HOME_SWIM_END) | 0));
    if (duration === 0) {
      place(path(1));
      timers.push(setTimeout(() => { setMoving(false); setSwimming(!home); if (home) setFacing(1); }, 0));
      return () => timers.forEach(clearTimeout);
    }
    const controls = animate(0, 1, {
      duration,
      ease: "linear",
      onUpdate: (p) => place(path(p)),
      onComplete: () => {
        setMoving(false);
        if (home) {
          setSwimming(false);
          setFacing(1);
        }
      },
    });
    return () => {
      controls.stop();
      timers.forEach(clearTimeout);
    };
  }, [roam, mode, reduced, place]);

  // Left alone, the goose wanders: a paddle now and then, and back to the dock sometimes.
  useEffect(() => {
    if (mode !== "idle" || reduced || hidden) return;
    const t = setInterval(() => {
      const id = ++tapId.current;
      const goHome = !onDock(pos.current) && Math.random() < 0.35;
      setRoam({ id, to: goHome ? "dock" : randomWaterSpot() });
    }, 11_000);
    return () => clearInterval(t);
  }, [mode, reduced, hidden]);

  // Pause decorative loops while the tab is hidden.
  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Each quiet ripple shows once, then clears.
  useEffect(() => {
    if (!scene.ripples.length) return;
    const t = setTimeout(() => scene.ripples.forEach(onRippleDone), reduced ? 400 : 3200);
    return () => clearTimeout(t);
  }, [scene.ripples, onRippleDone, reduced]);

  const standing = !swimming;
  const carrying = mode === "preparing" || mode === "departing" || mode === "returning" || mode === "delivering";
  const delivering = mode === "delivering";

  return (
    <svg
      ref={svgRef}
      viewBox={viewBox}
      preserveAspectRatio="xMidYMid slice"
      className={`absolute inset-0 size-full select-none ${hidden || reduced ? "lk-paused" : ""}`}
      role="img"
      aria-label="A quiet lake at sunset with a goose by a little dock"
    >
      <defs>
        <linearGradient id="lk-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a9a3c9" />
          <stop offset="0.38" stopColor="var(--lavender-haze)" />
          <stop offset="0.72" stopColor="var(--dusty-rose)" />
          <stop offset="1" stopColor="var(--sunset-apricot)" />
        </linearGradient>
        <linearGradient id="lk-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9b7bf" />
          <stop offset="0.08" stopColor="#9fb7bb" />
          <stop offset="0.35" stopColor="var(--water-teal)" />
          <stop offset="1" stopColor="var(--deep-water)" />
        </linearGradient>
        <radialGradient id="lk-bloom">
          <stop offset="0" stopColor="#fff3e2" stopOpacity="0.95" />
          <stop offset="0.25" stopColor="var(--sunset-apricot)" stopOpacity="0.6" />
          <stop offset="1" stopColor="var(--sunset-apricot)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="lk-glow">
          <stop offset="0" stopColor="#ffe2c4" stopOpacity="0.95" />
          <stop offset="1" stopColor="#ffe2c4" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="lk-haze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--lavender-haze)" stopOpacity="0" />
          <stop offset="1" stopColor="#efd3c8" stopOpacity="0.7" />
        </linearGradient>
        <linearGradient id="lk-shore" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--sage-grass)" />
          <stop offset="1" stopColor="var(--moss-accent)" />
        </linearGradient>
      </defs>
      <NatureDefs />
      <style>{SCENE_CSS + AMBIENCE_CSS + NATURE_CSS}</style>

      <g aria-hidden="true">
        {/* sky, sun, clouds */}
        <rect width="1600" height="500" fill="url(#lk-sky)" />
        <g transform={`translate(${sunX} 452)`}>
          <Sun r={54} reduced={reduced} />
        </g>
        {/* far-off clouds, faded for depth */}
        <g className="lk-drift" opacity="0.45">
          <g transform="translate(420 236)">
            <Cloud w={130} seed={0.83} />
          </g>
          <g transform="translate(1330 300)">
            <Cloud w={100} seed={0.41} />
          </g>
        </g>
      </g>
      {/* drifting clouds and the occasional flock: tappable, decorative */}
      <g aria-hidden="true">
        <Clouds onPoke={() => onPoke?.("cloud")} />
        <Flock onPoke={() => onPoke?.("flock")} />
      </g>
      <g aria-hidden="true">

        {/* far haze islands */}
        <path d="M 0 480 Q 120 452 260 474 Q 330 462 420 480 Z" fill="#b9a9c3" opacity="0.55" />
        <path d="M 1440 482 Q 1520 458 1600 470 L 1600 484 Z" fill="#b9a9c3" opacity="0.5" />

        {/* research islands (one per intermediary network) */}
        {scene.islands.map((island) => (
          <ResearchIsland key={island.slot} island={island} {...ISLAND_SPOTS[island.slot]} reduced={reduced} />
        ))}

        {/* water */}
        <rect y="480" width="1600" height="420" fill="url(#lk-water)" onClick={tapWater} className="cursor-pointer" />
        <rect y="478" width="1600" height="4" fill="#fff1e2" opacity="0.55" />
        <rect y="440" width="1600" height="60" fill="url(#lk-haze)" pointerEvents="none" />
        {/* reflection strip under the sun */}
        <g className="lk-shimmer" pointerEvents="none">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <rect key={i} x={sunX - (70 - i * 5) + ((i * 37) % 23) - 11} y={492 + i * 22} width={(140 - i * 10) * (0.7 + ((i * 13) % 5) / 10)} height="3" rx="1.5" fill="#fff0dc" opacity={0.6 - i * 0.05} />
          ))}
        </g>
        {/* gentle ripples */}
        {/* ripples where the water was tapped */}
        <g fill="none" stroke="#f4f7f5" strokeWidth="2.5" pointerEvents="none">
          {taps.map((t) => (
            <g key={t.id}>
              <ellipse className="lk-tap" cx={t.x} cy={t.y} rx="26" ry="5" />
              <ellipse className="lk-tap" style={{ animationDelay: ".25s", opacity: 0 }} cx={t.x} cy={t.y} rx="18" ry="3.5" />
            </g>
          ))}
        </g>
        <g fill="none" stroke="#e9f0ee" strokeWidth="2" pointerEvents="none">
          <ellipse className="lk-ripple" cx="860" cy="700" rx="40" ry="6" />
          <ellipse className="lk-ripple lk-d2" cx="1240" cy="790" rx="50" ry="7" />
          <ellipse className="lk-ripple lk-d3" cx="560" cy="840" rx="46" ry="6" />
        </g>

        {/* middle island, right */}
        <g>
          <ellipse cx="1360" cy="636" rx="250" ry="16" fill="var(--deep-water)" opacity="0.35" />
          <path d="M 1110 630 Q 1180 586 1300 580 Q 1440 574 1600 600 L 1600 640 Q 1400 650 1110 630 Z" fill="#efe1c8" />
          <path d="M 1130 616 Q 1200 560 1320 556 Q 1460 552 1600 576 L 1600 612 Q 1420 600 1300 604 Q 1200 606 1130 616 Z" fill="url(#lk-shore)" />
          <path d="M 1140 612 Q 1220 568 1330 564" stroke="var(--sunset-apricot)" strokeWidth="3" fill="none" opacity="0.5" />
          <Tree x={1300} y={566} s={1} />
          <Tree x={1388} y={560} s={0.75} />
          <Tree x={1500} y={566} s={1.1} />
        </g>

        {/* goose reply hotspot glow (below the goose so the goose stays readable) */}

        {/* foreground shore, left */}
        <path d="M 0 700 Q 160 676 300 690 Q 380 698 420 728 Q 330 760 180 770 Q 80 776 0 774 Z" fill="#efe1c8" />
        <path d="M 0 690 Q 150 660 290 676 Q 360 686 392 712 Q 300 724 180 730 Q 80 736 0 740 Z" fill="url(#lk-shore)" />
        <path d="M 40 676 Q 170 656 290 670" stroke="var(--sunset-apricot)" strokeWidth="3" fill="none" opacity="0.45" />
        {/* pebbles */}
        <ellipse cx="300" cy="742" rx="12" ry="6" fill="#d6cbbd" />
        <ellipse cx="322" cy="748" rx="7" ry="4" fill="#c9bfb4" />

        {/* dock */}
        <g>
          <path d="M 300 712 L 600 712 L 600 724 L 300 724 Z" fill="#a97f62" />
          <path d="M 300 704 L 600 704 L 600 714 L 300 714 Z" fill="#c69a78" />
          {[330, 380, 430, 480, 530, 580].map((x) => (
            <path key={x} d={`M ${x} 704 L ${x} 714`} stroke="#a97f62" strokeWidth="2" />
          ))}
          {[340, 470, 590].map((x) => (
            <g key={x}>
              <rect x={x - 6} y={722} width="12" height="46" fill="#8f6a52" />
              <ellipse cx={x} cy={770} rx="16" ry="3" fill="var(--deep-water)" opacity="0.35" />
            </g>
          ))}
          <path d="M 300 704 L 600 704" stroke="var(--sunset-apricot)" strokeWidth="2" opacity="0.6" />
        </g>
      </g>

      {/* the goose */}
      <g ref={gooseRef} transform={`translate(${SPOTS.dock.x} ${SPOTS.dock.y})`}>
        <g transform={`scale(${facing} 1)`}>
          {delivering && (
            <circle className={reduced ? "" : "lk-pulse"} cx="100" cy={swimming ? -127 : -149} r="48" fill="url(#lk-glow)" aria-hidden="true" />
          )}
          <g key={honk?.id ?? 0} className={honk && !reduced ? "lk-hop" : ""} onClick={tapGoose} style={{ cursor: "pointer" }}>
            <Goose mode={mode} standing={standing} carrying={carrying} moving={moving} reduced={reduced} />
          </g>
          {delivering && (
            // Pointer target only: the HTML "Open it" button is the accessible, keyboard equivalent.
            <g onClick={onEnvelope} aria-hidden="true" className="cursor-pointer">
              <circle cx="100" cy={swimming ? -127 : -149} r="36" fill="transparent" stroke="transparent" strokeWidth="3" strokeDasharray="6 6" />
            </g>
          )}
        </g>
        {honk && (
          <g key={honk.id} className={reduced ? "" : "lk-bubble"} aria-hidden="true" pointerEvents="none">
            <rect x={facing === 1 ? 70 : -150} y={swimming ? -210 : -235} width="96" height="34" rx="17" fill="#fffaf2" opacity="0.95" />
            <text x={facing === 1 ? 118 : -102} y={swimming ? -188 : -213} textAnchor="middle" fontSize="17" fontWeight="600" fill="var(--ui-ink)">
              {honk.text}
            </text>
          </g>
        )}
      </g>

      {/* quiet expiry ripples at the horizon */}
      {scene.ripples.map((b, i) => (
        <g key={b} fill="none" stroke="#f6efe6" strokeWidth="2" aria-hidden="true">
          <ellipse className="lk-expire" cx={SPOTS.horizon.x + i * 30} cy={SPOTS.horizon.y + 6} rx="30" ry="4" />
          <ellipse className="lk-expire lk-d2" cx={SPOTS.horizon.x + i * 30} cy={SPOTS.horizon.y + 6} rx="30" ry="4" />
        </g>
      ))}

      {/* foreground reeds */}
      <g aria-hidden="true">
        {[[60, 900, 120], [86, 900, 150], [110, 900, 110], [1490, 900, 130], [1520, 900, 160], [1548, 900, 120], [1572, 900, 140]].map(([x, y, h], i) => (
          <g key={i} className={`lk-sway ${i % 2 ? "lk-d2" : ""}`} style={{ transformOrigin: `${x}px ${y}px` }}>
            <path d={`M ${x} ${y} Q ${x - 6} ${y - h / 2} ${x + 4} ${y - h}`} stroke="var(--moss-accent)" strokeWidth="5" fill="none" strokeLinecap="round" />
            {i % 3 === 0 && <rect x={x - 1} y={y - h - 22} width="9" height="26" rx="4.5" fill="#8f6a52" />}
          </g>
        ))}
      </g>
    </svg>
  );
}

function facingFor(mode: SceneState["mode"]): 1 | -1 {
  return mode === "returning" || mode === "delivering" || mode === "celebrating" ? -1 : 1;
}

function Tree({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <NatureTree s={s * 0.95} seed={(x * 0.0137) % 1} fruit={x % 2 === 0} />
    </g>
  );
}

function ResearchIsland({ island, x, y, w, reduced }: { island: Island; x: number; y: number; w: number; reduced: boolean }) {
  const lit = island.status === "lit";
  const done = island.status === "done";
  const failed = island.status === "failed";
  return (
    <g>
      {island.label && <title>{`${island.label}'s network: ${island.status === "lit" ? "exploring" : island.status}`}</title>}
      {(lit || done) && (
        <ellipse className={lit && !reduced ? "lk-pulse" : ""} cx={x} cy={y - 8} rx={w * 0.75} ry={34} fill="url(#lk-glow)" opacity={done ? 0.75 : 1} />
      )}
      <path
        d={`M ${x - w / 2} ${y + 4} Q ${x - w / 4} ${y - 22} ${x} ${y - 24} Q ${x + w / 3} ${y - 22} ${x + w / 2} ${y + 4} Z`}
        fill={failed ? "#a9a3b6" : lit || done ? "#a8b39a" : "#a9a6bd"}
        opacity={failed ? 0.55 : lit || done ? 0.95 : 0.7}
        style={{ transition: "fill 1.2s ease, opacity 1.2s ease" }}
      />
      <circle cx={x - w / 8} cy={y - 26} r={9} fill={lit || done ? "#93a089" : "#a29fb6"} opacity="0.8" style={{ transition: "fill 1.2s ease" }} />
      <path d={`M ${x - w / 2 + 6} ${y + 2} Q ${x} ${y + 8} ${x + w / 2 - 6} ${y + 2}`} stroke="#f2e7de" strokeWidth="2" fill="none" opacity="0.6" />
    </g>
  );
}

const SCENE_CSS = `
.lk-drift { animation: lk-drift 90s ease-in-out infinite alternate; }
.lk-shimmer { animation: lk-shimmer 4.5s ease-in-out infinite; }
.lk-ripple { animation: lk-ripple 7s ease-out infinite; transform-box: fill-box; transform-origin: center; }
.lk-expire { animation: lk-ripple 2.8s ease-out 1 forwards; transform-box: fill-box; transform-origin: center; }
.lk-sway { animation: lk-sway 6s ease-in-out infinite alternate; }
.lk-pulse { animation: lk-pulse 2.4s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
.lk-d2 { animation-delay: -2.3s; }
.lk-d3 { animation-delay: -4.6s; }
.lk-paused * , .lk-paused { animation-play-state: paused !important; }
@keyframes lk-drift { from { transform: translateX(-30px); } to { transform: translateX(40px); } }
@keyframes lk-shimmer { 0%,100% { opacity: .75; } 50% { opacity: 1; } }
@keyframes lk-ripple { 0% { transform: scale(.4); opacity: 0; } 15% { opacity: .7; } 100% { transform: scale(2.4); opacity: 0; } }
@keyframes lk-sway { from { transform: rotate(-2.5deg); } to { transform: rotate(2.5deg); } }
@keyframes lk-pulse { 0%,100% { transform: scale(.92); opacity: .75; } 50% { transform: scale(1.06); opacity: 1; } }
`;
