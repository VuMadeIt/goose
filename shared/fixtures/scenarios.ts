/**
 * Named scenarios every lane can run against. Each is a goal for demo_sender
 * (or demo_loner) plus what the fake services should do.
 */
import type { DiscoveryGoal } from "../contracts";

export type ScenarioName = "sufficient" | "partial" | "empty" | "provider_failure";

export type Scenario = {
  name: ScenarioName;
  senderId: string;
  input: DiscoveryGoal;
  /** What the spec says must happen. Used by contract tests. */
  expect: { source: "local" | "hybrid" | "fixture"; minStrong: number; fallbackUsed: boolean; workers: number };
  workerFailure?: boolean;
};

const audience = (tags: string[], description: string) => ({
  description,
  tags,
  intent: "understand" as const,
  directFriendsOnly: false,
});

export const SCENARIOS: Record<ScenarioName, Scenario> = {
  sufficient: {
    name: "sufficient",
    senderId: "demo_sender",
    input: {
      goal: "Meet someone who just enjoys building weird things.",
      audience: audience(["indie games", "game design", "software projects", "game development"], "people who build games or odd software for fun"),
    },
    expect: { source: "local", minStrong: 3, fallbackUsed: false, workers: 0 },
  },
  partial: {
    name: "partial",
    senderId: "demo_sender",
    input: { goal: "Talk to someone into game design.", audience: audience(["game design"], "people into game design") },
    expect: { source: "hybrid", minStrong: 2, fallbackUsed: true, workers: 1 },
  },
  empty: {
    name: "empty",
    senderId: "demo_loner",
    input: { goal: "Find another poet.", audience: audience(["poetry"], "people who write poetry") },
    expect: { source: "local", minStrong: 0, fallbackUsed: false, workers: 0 },
  },
  provider_failure: {
    name: "provider_failure",
    senderId: "demo_sender",
    input: { goal: "Talk to someone into game design.", audience: audience(["game design"], "people into game design") },
    expect: { source: "hybrid", minStrong: 1, fallbackUsed: true, workers: 1 },
    workerFailure: true,
  },
};
