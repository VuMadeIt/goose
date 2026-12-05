import type { AudienceSpec, Evidence } from "@/shared/contracts";
import { excerpt, tokens } from "./text";

export type FieldKind = "interests" | "goals" | "bio" | "external_tags" | "external_bio" | "caption" | "linked_page" | "interest_signal";

const SOURCE_TYPE: Record<FieldKind, Evidence["sourceType"]> = {
  interests: "profile_interests",
  goals: "profile_interests",
  bio: "bio",
  external_tags: "profile_interests",
  external_bio: "bio",
  caption: "caption",
  linked_page: "linked_page",
  interest_signal: "interest_signal",
};

export interface ScorableField {
  kind: FieldKind;
  sourceRef: string;
  observedAt: string;
  /** For list fields (interests, tags) each item is matched on its own. */
  values: string[];
}

export interface ScoreResult {
  relevance: number;
  matchedTags: string[];
  evidence: Evidence[];
  missingSignals: string[];
  /** True when there was nothing to score against: unknown, not irrelevant. */
  unknown: boolean;
}

const FIELD_WEIGHT: Record<FieldKind, number> = {
  interests: 1,
  external_tags: 0.9,
  bio: 0.85,
  goals: 0.8,
  external_bio: 0.8,
  caption: 0.7,
  linked_page: 0.6,
  interest_signal: 0.35,
};

/**
 * Deterministic keyword/tag scorer. Cheap, explainable, and the fallback when models fail.
 * The output is a heuristic ranking score in [0, 1], not a probability.
 */
export function scoreAgainstAudience(audience: AudienceSpec, fields: ScorableField[]): ScoreResult {
  const queries = audience.tags.map((tag) => ({ tag, toks: [...new Set(tokens(tag))] })).filter((q) => q.toks.length > 0);
  const descToks = new Set(tokens(audience.description));
  const nonEmpty = fields.filter((f) => f.values.some((v) => v.trim().length > 0));
  const missingSignals = fields.filter((f) => !f.values.some((v) => v.trim())).map((f) => f.kind);

  if (nonEmpty.length === 0) {
    return { relevance: 0, matchedTags: [], evidence: [], missingSignals, unknown: true };
  }

  const tagScores: number[] = [];
  const matchedTags: string[] = [];
  const evidenceByField = new Map<ScorableField, Set<string>>();

  for (const q of queries) {
    let best = 0;
    let bestField: ScorableField | null = null;
    let bestValue = "";
    for (const f of nonEmpty) {
      for (const value of f.values) {
        const vt = new Set(tokens(value));
        if (vt.size === 0) continue;
        const hits = q.toks.filter((t) => vt.has(t)).length;
        if (hits === 0) continue;
        const coverage = hits / q.toks.length;
        const s = (coverage === 1 ? 1 : 0.45 * coverage) * FIELD_WEIGHT[f.kind];
        if (s > best) {
          best = s;
          bestField = f;
          bestValue = value;
        }
      }
    }
    tagScores.push(best);
    if (bestField && best >= 0.3) {
      matchedTags.push(q.tag);
      if (!evidenceByField.has(bestField)) evidenceByField.set(bestField, new Set());
      evidenceByField.get(bestField)!.add(bestValue);
    }
  }

  let descScore = 0;
  if (descToks.size > 0) {
    const all = new Set(nonEmpty.flatMap((f) => f.values.flatMap(tokens)));
    const hits = [...descToks].filter((t) => all.has(t)).length;
    descScore = Math.min(1, hits / Math.min(descToks.size, 4));
  }

  const sorted = [...tagScores].sort((a, b) => b - a);
  const top = sorted[0] ?? 0;
  const rest = sorted.slice(1).reduce((s, x) => s + x, 0);
  const relevance = Math.min(1, top * 0.7 + rest * 0.12 + descScore * 0.2);

  const evidence: Evidence[] = [...evidenceByField.entries()].map(([f, values]) => ({
    sourceType: SOURCE_TYPE[f.kind],
    sourceRef: f.sourceRef,
    excerptOrSummary: excerpt([...values].join(", ")),
    observedAt: f.observedAt,
  }));

  return { relevance: round(relevance), matchedTags, evidence, missingSignals, unknown: false };
}

const round = (x: number) => Math.round(x * 1000) / 1000;
