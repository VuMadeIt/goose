import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DiscoveryPanel } from "@/features/discovery/DiscoveryPanel";
import { BottleJourney } from "@/features/network/BottleJourney";

async function Panel({ searchParams }: { searchParams: Promise<{ design?: string; run?: string }> }) {
  const { design, run } = await searchParams;
  // ?run=<runId>: the sent-bottle journey view on its own, as the shell will show it.
  if (run) return <BottleJourney discoveryRunId={run} />;
  return <DiscoveryPanel initialDesign={design} />;
}

/** Lucas's dev route (L1/L2): the real discovery service on labeled fixture worlds. */
export default function DevDiscoveryPage({ searchParams }: { searchParams: Promise<{ design?: string; run?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <section className="text-ui-ink">
      <p className="mb-4 text-sm text-ui-muted">Labeled fixture data. Research paths are suggestions, never deliveries.</p>
      <Suspense fallback={null}>
        <Panel searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
