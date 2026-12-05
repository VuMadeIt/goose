import { Suspense } from "react";
import type { Metadata } from "next";
import { ForwardFromParams } from "./ForwardFromParams";

export const metadata: Metadata = {
  title: "Can you pass this on? · Goose",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ForwardRoute({ params }: PageProps<"/forward/[token]">) {
  return (
    <Suspense fallback={<main className="min-h-screen flex-1 bg-gradient-to-b from-lavender-haze via-dusty-rose to-water-teal" />}>
      <ForwardFromParams params={params} />
    </Suspense>
  );
}
