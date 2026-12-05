"use client";
import { useEffect, useMemo, useState } from "react";
import type { Actor, GooseEvent } from "@/shared/contracts";
import { createFixtureWorld, type FixtureWorld, type ScenarioName } from "@/shared/fixtures";

/** Creates a fixture world in the browser and collects the events `actor` may see. */
export function useFixtureWorld(scenario: ScenarioName, actor: Actor, stepDelayMs = 500) {
  const world = useMemo(() => createFixtureWorld({ scenario, stepDelayMs }), [scenario, stepDelayMs]);
  const [log, setLog] = useState<{ world: FixtureWorld | null; events: GooseEvent[] }>({ world: null, events: [] });

  useEffect(
    () =>
      world.bus.subscribe(actor, {}, (e) =>
        setLog((prev) => ({ world, events: prev.world === world ? [...prev.events, e] : [e] })),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [world],
  );

  return { world, events: log.world === world ? log.events : [] };
}
