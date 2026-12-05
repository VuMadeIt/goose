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

/**
 * Demo people (fixtures, `isFixture: true`, labeled in the UI). Names and attributes read like a
 * real friend group so the demo feels lived-in; ids stay stable for tests. The first interest in
 * each list is the one the scenarios match on: extra interests never overlap scenario goals.
 */
export const FIXTURE_PROFILES: Profile[] = [
  profile("demo_sender", "Wajeeh A", ["building weird things", "indie games", "bouldering", "late-night ramen"], "Third-year CS. Makes odd little tools and keeps a jar of half-finished side projects."),
  profile("demo_friend_a", "James H", ["game design", "board games", "Raptors games", "film photography"], "Runs a monthly board game night. Will explain the rules twice, happily."),
  profile("demo_friend_b", "Jay Chopra", ["software projects", "hackathons", "pickup basketball", "bubble tea"], "Always shipping side projects. Currently: a bus-times app nobody asked for."),
  profile("demo_target_1", "Ricky P", ["indie games", "bowling", "pixel art", "lo-fi playlists"], "Makes small indie games on weekends. Thursday bowling league, terrible average."),
  profile("demo_target_2", "Priya S", ["game design", "bowling", "tabletop RPGs", "sketching"], "Game design student. Runs a D&D campaign that's been going for two years."),
  profile("demo_target_3", "Omar K", ["software projects", "building weird things", "mechanical keyboards", "cycling"], "Builds weird software for fun. Has opinions about keyboard switches."),
  profile("demo_unrelated", "Hannah W", ["gardening", "pottery", "trail running"], "Grows far too many tomatoes. Throws mugs on Sundays."),
  profile("demo_blank", "Sam T", [], ""),
  profile("demo_blocked", "Tyler B", ["indie games"], "Indie game fan."),
  profile("demo_third_hop", "Noah R", ["game development", "indie games", "speedrunning"], "Game developer. Speedruns old platformers badly."),
  profile("demo_loner", "Ines M", ["poetry", "open mics", "thrifting"], "New here. Writes poems on the subway."),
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
    username: "jay.ships.things",
    publicBio: "Always shipping side projects. Hackathons most weekends.",
    interestTags: ["software projects"],
    fetchedAt: FIXTURE_NOW,
  },
  {
    id: "xp_target_4",
    platform: "instagram",
    externalId: "ig_ext_target_4",
    username: "kai.makes.games",
    publicBio: "Prototyping strange game mechanics. Game jams, pixel art, too much coffee.",
    interestTags: ["game design", "building weird things"],
    fetchedAt: FIXTURE_NOW,
  },
];

/** Observed (not confirmed) edges. Jay's (friend_b) Instagram account mutually follows ext_target_4. */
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
