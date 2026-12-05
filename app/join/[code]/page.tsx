import { Suspense } from "react";
import type { Metadata } from "next";
import { JoinFromParams } from "./JoinFromParams";

export const metadata: Metadata = {
  title: "Join Goose",
  description: "A friend invited you to Goose.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function JoinPage({ params }: PageProps<"/join/[code]">) {
  return (
    <Suspense fallback={<main className="min-h-screen flex-1 bg-gradient-to-b from-lavender-haze via-dusty-rose to-water-teal" />}>
      <JoinFromParams params={params} />
    </Suspense>
  );
}
