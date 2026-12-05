import Link from "next/link";

/** Placeholder home. Wajeeh (W1) replaces this with the workspace shell and lake scene. */
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-16 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">Goose</h1>
      <p className="text-ui-muted">Good people are closer than you think.</p>
      {process.env.NODE_ENV !== "production" && (
        <Link href="/dev" className="underline">
          Dev routes
        </Link>
      )}
    </main>
  );
}
