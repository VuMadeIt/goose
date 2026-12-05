/**
 * Plain-language copy for a match (W2): who they connect through and why Goose kept them.
 * Built only from the candidate's own route explanation and evidence: never scores, never raw posts.
 */
import type { Candidate, Evidence } from "@/shared/contracts";

/** The friend the route goes through, read from the explanation the search wrote. */
export function viaName(c: Pick<Candidate, "explanation">): string | null {
  const e = c.explanation;
  const through = /connected through ([^.(;]+)/i.exec(e);
  if (through) return through[1]!.trim();
  const pass = /(?:^|;\s*)([^;]+?) could pass it on/i.exec(e);
  return pass ? pass[1]!.trim() : null;
}

/** "One friend away · through James H" (or who could pass it on, for people not on Goose). */
export function routeLine(c: Pick<Candidate, "explanation" | "deliveryChannel">): string {
  const via = viaName(c);
  if (!via) return "One friend away";
  return c.deliveryChannel === "forwarded" ? `One friend away · ${via} can pass it on` : `One friend away · through ${via}`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function bullet(e: Evidence): string | null {
  const x = e.excerptOrSummary.trim().replace(/\.$/, "");
  if (!x) return null;
  // Already a sentence (fixtures, research summaries).
  if (/^(public bio|their |posts |shared interest:)/i.test(x)) return cap(x.replace(/^shared interest:\s*/i, "Into "));
  switch (e.sourceType) {
    case "profile_interests":
      return `Into ${x}`;
    case "bio":
      return `Bio mentions ${x}`;
    case "caption":
      return `Posts about ${x}`;
    case "linked_page":
      return `Their page mentions ${x}`;
    case "interest_signal":
      return `Interested in ${x}`;
    default:
      return cap(x);
  }
}

/** Up to three "Why Goose found them" lines, ending with the connection itself. */
export function whyBullets(c: Pick<Candidate, "evidence">, max = 3): string[] {
  const lines = [...new Set(c.evidence.map(bullet).filter((l): l is string => !!l).map((l) => (l.length > 90 ? `${l.slice(0, 87)}…` : l)))];
  return [...lines.slice(0, max - 1), "Connected through someone you know"];
}
