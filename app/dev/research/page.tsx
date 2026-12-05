import { notFound } from "next/navigation";
import { ResearchTester } from "./ResearchTester";

/** CaptAPI trial: try "Research this match" on any public Instagram handle (dev only). */
export default function DevResearchPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <section className="max-w-2xl text-ui-ink">
      <h1 className="mb-1 text-lg font-semibold">Research this match · CaptAPI trial</h1>
      <p className="mb-4 text-sm text-ui-muted">
        Live data: reads a real public Instagram account through CaptAPI, the page its bio links to, and the other public accounts linked from it. Each run spends CaptAPI credits (about 3–10; a repeat within 24 h is mostly free).
      </p>
      <ResearchTester />
    </section>
  );
}
