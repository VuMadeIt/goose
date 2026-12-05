import { notFound } from "next/navigation";
import { DiscoveryPanel } from "@/features/discovery/DiscoveryPanel";

export const dynamic = "force-dynamic";

/** Lucas's dev route (L1/L2): the real discovery service on labeled fixture worlds. */
export default async function DevDiscoveryPage({ searchParams }: { searchParams: Promise<{ design?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { design } = await searchParams;
  return (
    <section className="text-ui-ink">
      <p className="mb-4 text-sm text-ui-muted">Labeled fixture data. Research paths are suggestions, never deliveries.</p>
      <DiscoveryPanel initialDesign={design} />
    </section>
  );
}
