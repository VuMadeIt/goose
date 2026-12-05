import { describe, expect, it } from "vitest";
import { ExpiryError, formatRemaining, isPastExpiry, resolveExpiry } from "./expiry";

const now = new Date("2026-12-05T18:00:00.000Z");

describe("expiry", () => {
  it("resolves presets from the release moment", () => {
    expect(resolveExpiry({ kind: "preset", hours: 1 }, now)).toBe("2026-12-05T19:00:00.000Z");
    expect(resolveExpiry({ kind: "preset", hours: 24 }, now)).toBe("2026-12-06T18:00:00.000Z");
  });
  it("accepts a custom future time inside the window and rejects the rest", () => {
    expect(resolveExpiry({ kind: "custom", at: "2026-12-05T20:30:00.000Z" }, now)).toBe("2026-12-05T20:30:00.000Z");
    expect(() => resolveExpiry({ kind: "custom", at: "2026-12-05T17:00:00.000Z" }, now)).toThrow(ExpiryError);
    expect(() => resolveExpiry({ kind: "custom", at: "2026-12-05T18:01:00.000Z" }, now)).toThrow(ExpiryError);
    expect(() => resolveExpiry({ kind: "custom", at: "2027-01-05T18:00:00.000Z" }, now)).toThrow(ExpiryError);
  });
  it("treats the expiry instant itself as expired", () => {
    expect(isPastExpiry("2026-12-05T18:00:00.000Z", now)).toBe(true);
    expect(isPastExpiry("2026-12-05T18:00:00.001Z", now)).toBe(false);
    expect(isPastExpiry(null, now)).toBe(false);
  });
  it("formats a calm countdown", () => {
    expect(formatRemaining("2026-12-05T18:20:00.000Z", now)).toBe("20m left");
    expect(formatRemaining("2026-12-06T17:12:00.000Z", now)).toBe("23h 12m left");
    expect(formatRemaining("2026-12-07T18:00:00.000Z", now)).toBe("2d left");
    expect(formatRemaining("2026-12-05T17:00:00.000Z", now)).toBe("expired");
  });
});
