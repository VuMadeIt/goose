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
  horizon: { x: 1188, y: 494, scale: 0.2 },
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
