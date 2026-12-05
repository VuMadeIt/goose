/** Fixture identities for dev routes and tests ONLY. Never import from production code paths. */
import type { Actor } from "../contracts";

export const FIXTURE_ACTORS = {
  sender: { kind: "profile", profileId: "demo_sender" },
  friendA: { kind: "profile", profileId: "demo_friend_a" },
  friendB: { kind: "profile", profileId: "demo_friend_b" },
  target2: { kind: "profile", profileId: "demo_target_2" },
  loner: { kind: "profile", profileId: "demo_loner" },
  guest: { kind: "guest", guestId: "demo_guest" },
} as const satisfies Record<string, Actor>;
