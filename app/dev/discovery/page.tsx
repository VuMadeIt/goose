import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DiscoveryPanel } from "@/features/discovery/DiscoveryPanel";

async function Panel({ searchParams }: { searchParams: Promise<{ design?: string }> }) {
  const { design } = await searchParams;
  return <DiscoveryPanel initialDesign={design} />;
}

/** Lucas's dev route (L1/L2): the real discovery service on labeled fixture worlds. */
export default function DevDiscoveryPage({ searchParams }: { searchParams: Promise<{ design?: string }> }) {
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
