import { notFound } from "next/navigation";
import Link from "next/link";

/** Dev-only routes running on fixtures. Never available in production. */
export default function DevLayout({ children }: LayoutProps<"/dev">) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <nav className="flex gap-4 border-b border-ui-muted/20 px-6 py-3 text-sm">
        <span className="font-semibold">Goose dev · fixture data</span>
        <Link href="/dev/world">/dev/world (Wajeeh)</Link>
        <Link href="/dev/discovery">/dev/discovery (Lucas)</Link>
        <Link href="/dev/messaging">/dev/messaging (James)</Link>
        <Link href="/dev/research">/dev/research (CaptAPI trial)</Link>
      </nav>
      <div className="flex-1 p-6">{children}</div>
    </div>
  );
}
