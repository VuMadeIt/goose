"use client";

import { routeLabel } from "@/features/discovery/state";
import { useDiscoveryReplay } from "@/features/discovery/useDiscoveryRun";
import { JourneyGraph } from "./JourneyGraph";

/**
 * The route a sent bottle took: sender → friend → person, from the search it was released from.
 * Sender-only (the discovery API answers 404 to anyone else). `only` limits it to the people the
 * bottle actually went to (their candidateRowIds).
 */
export function BottleJourney({ discoveryRunId, only }: { discoveryRunId: string | null; only?: string[] }) {
  if (!discoveryRunId) {
    return <p className="text-sm text-ui-muted">This bottle wasn&apos;t sent from a search, so there&apos;s no route to show.</p>;
  }
  return <Replay key={discoveryRunId} runId={discoveryRunId} only={only} />;
}

function Replay({ runId, only }: { runId: string; only?: string[] }) {
  const { view, error } = useDiscoveryReplay(runId);
  if (error) return <p className="text-sm text-ui-muted">{error}</p>;
  if (!view.result) return <p className="text-sm text-ui-muted">Finding the route Goose took…</p>;
  const labels = view.result.routeLabels ?? {};
  const keep = only ? new Set(only) : null;
  const candidates = keep ? view.result.candidates.filter((c) => keep.has(c.candidateRowId)) : view.result.candidates;
  const used = new Set(candidates.flatMap((c) => c.paths.map((p) => routeLabel(labels, p))));
  const islands = keep ? view.islands.filter((i) => used.has(i.label)) : view.islands;
  return (
    <figure className="text-ui-ink">
      <JourneyGraph islands={islands} candidates={candidates} routeLabels={labels} />
      <figcaption className="mt-2 text-xs text-ui-muted">
        {candidates.length === 1 ? "1 person" : `${candidates.length} people`}, each through someone you know. Dashed lines are routes Goose hasn&apos;t confirmed as friendships.
      </figcaption>
    </figure>
  );
}
