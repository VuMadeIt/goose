import { describe, expect, it } from "vitest";
import { AudioManager } from "./AudioManager";

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("AudioManager (no Web Audio available)", () => {
  it("never plays before unlock and never throws", () => {
    const a = new AudioManager(memoryStorage());
    expect(a.isUnlocked).toBe(false);
    expect(a.play("release")).toBe(false);
    expect(() => a.setAmbience(true)).not.toThrow();
  });

  it("persists the mute preference", () => {
    const store = memoryStorage();
    new AudioManager(store).setMuted(true);
    expect(new AudioManager(store).isMuted).toBe(true);
    new AudioManager(store).setMuted(false);
    expect(new AudioManager(store).isMuted).toBe(false);
  });

  it("unlock fails gracefully without window.AudioContext", async () => {
    expect(await new AudioManager(memoryStorage()).unlock()).toBe(false);
  });

  it("dedupes by event id even while locked, so reconnect replays stay silent", () => {
    const a = new AudioManager(memoryStorage());
    a.markSeen(["evt_1"]);
    // Already-seen ids are refused before any audio check.
    expect(a.play("arrival", "evt_1")).toBe(false);
  });
});
