/**
 * Where the goose is for each mode, and how long each timed clip lasts.
 * Scene coordinates are in the lake's 1600×900 viewBox.
 *
 * Timed modes end with `anim.done` from a timer in the controller, not from the animation
 * library, so state stays correct even when animation is disabled or fails.
 */
import type { GooseMode } from "./sceneMachine";

export type Spot = { x: number; y: number; scale: number };

export const SPOTS = {
  dock: { x: 432, y: 704, scale: 1 },
  dockEdge: { x: 540, y: 706, scale: 1 },
  nearWater: { x: 660, y: 778, scale: 0.96 },
  midLake: { x: 920, y: 640, scale: 0.55 },
  /** At the foot of the plate's left far island: the goose swims out to an island, not open water. */
  horizon: { x: 770, y: 484, scale: 0.2 },
} satisfies Record<string, Spot>;

/** Duration of each timed clip in ms (full motion). */
export const CLIP_MS: Partial<Record<GooseMode, number>> = {
  departing: 5200,
  returning: 4600,
  celebrating: 1400,
  expired: 2600,
};

/** With reduced motion the clips still run, briefly, so the state machine keeps its order. */
export const REDUCED_CLIP_MS = 250;

export const clipMs = (mode: GooseMode, reduced: boolean) => {
  const ms = CLIP_MS[mode];
  return ms === undefined ? undefined : reduced ? REDUCED_CLIP_MS : ms;
};

/** Resting spot for modes that don't move along a path. */
export function restingSpot(mode: GooseMode): Spot {
  switch (mode) {
    case "away":
    case "expired":
      return SPOTS.horizon;
    case "delivering":
    case "celebrating":
      return SPOTS.nearWater;
    default:
      return SPOTS.dock;
  }
}

/** Standing on the dock vs. swimming. */
export const isStanding = (mode: GooseMode) => mode === "idle" || mode === "listening" || mode === "preparing";

/** Human description for the live region (works with animation and sound off). */
export const MODE_TEXT: Record<GooseMode, string> = {
  idle: "Goose is resting by the dock.",
  listening: "Goose is listening.",
  preparing: "Goose picked up your letter.",
  departing: "Goose is setting off across the lake with your message.",
  away: "Goose is out on the lake carrying your message.",
  returning: "Goose is coming back with a reply!",
  delivering: "Goose has a reply for you. Open the envelope to read it.",
  celebrating: "Reply opened.",
  expired: "A message quietly expired.",
};

// ---- Roaming (decoration only: the goose paddles about while idle, or swims to a tapped spot) ----

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const bez = (a: number, c: number, b: number, t: number) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The part of the lake the goose may roam: open water in front of the dock and the islands. */
export const ROAM_BOUNDS = { minX: 580, maxX: 1460, minY: 650, maxY: 850 };

/** True when the goose is standing on the dock (not in the water). */
export const onDock = (s: Spot) => s.y < SPOTS.dock.y + 14 && s.x < SPOTS.dockEdge.x + 12;

/** A water spot from scene coordinates: clamped to open water, sized by distance (perspective). */
export function waterSpot(x: number, y: number): Spot {
  const cy = clamp(y, ROAM_BOUNDS.minY, ROAM_BOUNDS.maxY);
  // keep clear of the right-hand island's shore
  const cx = clamp(x, ROAM_BOUNDS.minX, cy < 700 ? 1080 : ROAM_BOUNDS.maxX);
  const t = (cy - SPOTS.horizon.y) / (SPOTS.nearWater.y - SPOTS.horizon.y);
  return { x: cx, y: cy, scale: clamp(lerp(SPOTS.horizon.scale, SPOTS.nearWater.scale, t), 0.45, 1.05) };
}

/** A random spot to paddle to; `rand` is injectable for tests. */
export function randomWaterSpot(rand: () => number = Math.random): Spot {
  return waterSpot(lerp(620, 1060, rand()), lerp(690, 840, rand()));
}

/** Fraction of a roam path spent swimming before the goose climbs back onto the dock. */
export const HOME_SWIM_END = 0.7;
/** Fraction of a roam path spent on the dock before the goose hops into the water. */
export const OFF_DOCK_END = 0.3;

/** Water → dock: swim to the dock edge, hop up, walk home. */
export function homePath(from: Spot): (p: number) => Spot {
  const { nearWater, dockEdge, dock } = SPOTS;
  return (p) => {
    if (p < HOME_SWIM_END) {
      const t = ease(p / HOME_SWIM_END);
      return { x: bez(from.x, (from.x + nearWater.x) / 2, nearWater.x, t), y: bez(from.y, Math.max(from.y, nearWater.y) + 20, nearWater.y, t), scale: lerp(from.scale, nearWater.scale, t) };
    }
    if (p < 0.85) {
      const t = (p - HOME_SWIM_END) / (0.85 - HOME_SWIM_END);
      return { x: lerp(nearWater.x, dockEdge.x, t), y: lerp(nearWater.y, dockEdge.y, t) - Math.sin(t * Math.PI) * 26, scale: lerp(nearWater.scale, dockEdge.scale, t) };
    }
    const t = ease((p - 0.85) / 0.15);
    return { x: lerp(dockEdge.x, dock.x, t), y: lerp(dockEdge.y, dock.y, t), scale: 1 };
  };
}

/** Anywhere → a water spot. From the dock it walks to the edge and hops in first. */
export function roamPath(from: Spot, to: Spot): (p: number) => Spot {
  const swim = (a: Spot, p: number): Spot => {
    const t = ease(p);
    return { x: lerp(a.x, to.x, t), y: bez(a.y, (a.y + to.y) / 2 + 18, to.y, t), scale: lerp(a.scale, to.scale, t) };
  };
  if (!onDock(from)) return (p) => swim(from, p);
  const { dockEdge, nearWater } = SPOTS;
  return (p) => {
    if (p < 0.18) {
      const t = ease(p / 0.18);
      return { x: lerp(from.x, dockEdge.x, t), y: lerp(from.y, dockEdge.y, t), scale: 1 };
    }
    if (p < OFF_DOCK_END) {
      const t = (p - 0.18) / (OFF_DOCK_END - 0.18);
      return { x: lerp(dockEdge.x, nearWater.x, t), y: lerp(dockEdge.y, nearWater.y, t) - Math.sin(t * Math.PI) * 26, scale: lerp(1, nearWater.scale, t) };
    }
    return swim(nearWater, (p - OFF_DOCK_END) / (1 - OFF_DOCK_END));
  };
}

/** Seconds for a roam: a calm paddle, never instant, never forever. */
export const roamSeconds = (from: Spot, to: Spot) => clamp(Math.hypot(to.x - from.x, to.y - from.y) / 150, 1.6, 6);
