/**
 * Synthetic fixture graph (spec §5.0). Never real people. Every row is isFixture.
 *
 *   demo_sender ── demo_friend_a ── demo_target_1 (indie games) ── demo_third_hop (must be excluded)
 *        │                     ├── demo_target_2 (game design)
 *        │                     └── demo_blocked (indie games; blocked by sender)
 *        └──── demo_friend_b ── demo_target_3 (software projects)
 *                              ├── demo_unrelated (gardening)
 *                              ├── demo_blank (no bio, no interests)
 *                              └┄┄ ext_target_4 (external, observed Instagram mutual of friend B)
 *   demo_loner has no friends (empty-graph scenario).
 */
import type { ExternalProfile, Friendship, Profile, SocialEdge } from "../contracts";

export const FIXTURE_NOW = "2026-12-05T18:00:00.000Z";

const profile = (id: string, displayName: string, interests: string[], bio = "", extra: Partial<Profile> = {}): Profile => ({
  id,
  authUserId: null,
  displayName,
  bio,
  interests,
  goals: "",
  instagramHandle: null,
  discoverable: true,
  deliveryOptIn: true,
  isFixture: true,
  createdAt: FIXTURE_NOW,
  ...extra,
});

export const FIXTURE_PROFILES: Profile[] = [
  profile("demo_sender", "Demo Sender", ["building weird things", "indie games"], "Likes making odd little tools."),
  profile("demo_friend_a", "Demo Friend A", ["game design"], "Plays too many board games."),
  profile("demo_friend_b", "Demo Friend B", ["software projects"], "Always shipping side projects."),
  profile("demo_target_1", "Demo Target 1", ["indie games"], "Makes small indie games on weekends."),
  profile("demo_target_2", "Demo Target 2", ["game design"], "Studying game design."),
  profile("demo_target_3", "Demo Target 3", ["software projects", "building weird things"], "Builds weird software for fun."),
  profile("demo_unrelated", "Demo Unrelated", ["gardening"], "Grows tomatoes."),
  profile("demo_blank", "Demo Blank", [], ""),
  profile("demo_blocked", "Demo Blocked", ["indie games"], "Indie game fan."),
  profile("demo_third_hop", "Demo Third Hop", ["game development", "indie games"], "Game developer."),
  profile("demo_loner", "Demo Loner", ["poetry"], "New here."),
];

const friendship = (a: string, b: string): Friendship => {
  const [userA, userB] = a < b ? [a, b] : [b, a];
  return { id: `f_${userA}_${userB}`, userA, userB, status: "accepted", requestedBy: a, acceptedAt: FIXTURE_NOW };
};

export const FIXTURE_FRIENDSHIPS: Friendship[] = [
  friendship("demo_sender", "demo_friend_a"),
  friendship("demo_sender", "demo_friend_b"),
  friendship("demo_friend_a", "demo_target_1"),
  friendship("demo_friend_a", "demo_target_2"),
  friendship("demo_friend_a", "demo_blocked"),
  friendship("demo_friend_b", "demo_target_3"),
  friendship("demo_friend_b", "demo_unrelated"),
  friendship("demo_friend_b", "demo_blank"),
  friendship("demo_target_1", "demo_third_hop"),
];

/** sender has blocked demo_blocked. */
export const FIXTURE_BLOCKS: Array<{ blockerId: string; blockedId: string }> = [
  { blockerId: "demo_sender", blockedId: "demo_blocked" },
];

export const FIXTURE_EXTERNAL_PROFILES: ExternalProfile[] = [
  {
    id: "xp_friend_b",
    platform: "instagram",
    externalId: "ig_demo_friend_b",
    username: "demo.friend.b",
    publicBio: "Always shipping side projects.",
    interestTags: ["software projects"],
    fetchedAt: FIXTURE_NOW,
  },
  {
    id: "xp_target_4",
    platform: "instagram",
    externalId: "ig_ext_target_4",
    username: "ext.target.4",
    publicBio: "Prototyping strange game mechanics.",
    interestTags: ["game design", "building weird things"],
    fetchedAt: FIXTURE_NOW,
  },
];

/** Observed (not confirmed) edges. friend_b's Instagram account mutually follows ext_target_4. */
export const FIXTURE_SOCIAL_EDGES: SocialEdge[] = [
  { sourceExternalId: "ig_demo_friend_b", targetExternalId: "ig_ext_target_4", relationshipType: "mutual", provenance: "fixture", observedAt: FIXTURE_NOW },
];

/** Maps a Goose profile to its (fixture) Instagram identity. */
export const FIXTURE_IDENTITIES: Record<string, string> = { demo_friend_b: "ig_demo_friend_b" };

export function fixtureProfile(id: string): Profile {
  const p = FIXTURE_PROFILES.find((x) => x.id === id);
  if (!p) throw new Error(`unknown fixture profile ${id}`);
  return p;
}
