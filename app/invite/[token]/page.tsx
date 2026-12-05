import { Suspense } from "react";
import type { Metadata } from "next";
import { InviteFromParams } from "./InviteFromParams";

export const metadata: Metadata = {
  title: "A stray goose has come to find you",
  description: "A message drifted through people you know.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <Suspense fallback={<main className="min-h-screen flex-1 bg-lavender-haze" />}>
      <InviteFromParams params={params} />
    </Suspense>
  );
}
