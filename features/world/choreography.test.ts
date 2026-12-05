import { describe, expect, it } from "vitest";
import { homePath, onDock, randomWaterSpot, ROAM_BOUNDS, roamPath, roamSeconds, SPOTS, waterSpot } from "./choreography";

describe("goose roaming", () => {
  it("keeps tapped spots in open water and shrinks the goose with distance", () => {
    const far = waterSpot(900, 100);
    const near = waterSpot(900, 2000);
    expect(far.y).toBe(ROAM_BOUNDS.minY);
    expect(near.y).toBe(ROAM_BOUNDS.maxY);
    expect(far.scale).toBeLessThan(near.scale);
    expect(waterSpot(0, 800).x).toBe(ROAM_BOUNDS.minX);
    expect(waterSpot(1600, 660).x).toBeLessThanOrEqual(1080); // clear of the island shore
  });

  it("random spots are always in the water, never on the dock", () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 200; i++) {
      const s = randomWaterSpot(rand);
      expect(onDock(s)).toBe(false);
      expect(s.x).toBeGreaterThanOrEqual(ROAM_BOUNDS.minX);
      expect(s.y).toBeLessThanOrEqual(ROAM_BOUNDS.maxY);
    }
  });

  it("leaves the dock via the edge and ends exactly where it was sent", () => {
    const to = waterSpot(1000, 760);
    const path = roamPath(SPOTS.dock, to);
    expect(path(0)).toMatchObject({ x: SPOTS.dock.x, y: SPOTS.dock.y });
    expect(path(1).x).toBeCloseTo(to.x);
    expect(path(1).y).toBeCloseTo(to.y);
    expect(onDock(SPOTS.dock)).toBe(true);
  });

  it("comes home from anywhere in the water and stands on the dock", () => {
    const from = waterSpot(1200, 820);
    const path = homePath(from);
    expect(path(0).x).toBeCloseTo(from.x);
    expect(path(1)).toMatchObject({ x: SPOTS.dock.x, y: SPOTS.dock.y, scale: 1 });
  });

  it("paddles at a calm, bounded pace", () => {
    expect(roamSeconds(SPOTS.dock, SPOTS.dock)).toBe(1.6);
    expect(roamSeconds(SPOTS.dock, waterSpot(1460, 850))).toBeLessThanOrEqual(6);
  });
});
