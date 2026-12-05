import { describe, expect, it } from "vitest";
import { routeLine, viaName, whyBullets } from "./matchCopy";

const ev = (sourceType: "profile_interests" | "bio" | "caption", excerptOrSummary: string) => ({ sourceType, sourceRef: "x", excerptOrSummary, observedAt: "2026-01-01T00:00:00.000Z" });

describe("match copy", () => {
  it("reads the friend from the route explanation", () => {
    expect(viaName({ explanation: "Shares your interest in bowling; connected through James H." })).toBe("James H");
    expect(viaName({ explanation: "Shares your interest in bowling; connected through James H (+1 more route)." })).toBe("James H");
    expect(viaName({ explanation: "Public bio mentions indie games; Jay Chopra could pass it on." })).toBe("Jay Chopra");
    expect(viaName({ explanation: "Possible match" })).toBeNull();
  });

  it("says how far away they are, without scores", () => {
    expect(routeLine({ explanation: "x; connected through James H.", deliveryChannel: "in_app" })).toBe("One friend away · through James H");
    expect(routeLine({ explanation: "x; Jay Chopra could pass it on.", deliveryChannel: "forwarded" })).toBe("One friend away · Jay Chopra can pass it on");
  });

  it("turns evidence into short why-lines and always ends with the connection", () => {
    expect(whyBullets({ evidence: [ev("profile_interests", "indie games, bowling"), ev("caption", "short-form tech videos")] })).toEqual([
      "Into indie games, bowling",
      "Posts about short-form tech videos",
      "Connected through someone you know",
    ]);
    expect(whyBullets({ evidence: [ev("bio", "Public bio mentions pixel art")] })).toEqual(["Public bio mentions pixel art", "Connected through someone you know"]);
    expect(whyBullets({ evidence: [] })).toEqual(["Connected through someone you know"]);
  });
});
