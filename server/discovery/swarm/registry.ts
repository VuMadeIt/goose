/** Internal, typed limitation; flattened to user-facing strings in DiscoveryResult.limitations. */
export interface Limitation {
  code: string;
  message: string;
}
import type { ScorableField } from "@/server/discovery/local/scoring";
import type { ProviderPost, ProviderProfile } from "@/server/providers/types";

export interface IntermediaryInfo {
  slot: 0 | 1 | 2;
  externalId: string;
  /** Privacy-safe label shown to the sender (first name for Goose friends, @handle for their own mutuals). */
  label: string;
  edge: "friendship" | "observed_mutual";
  profileId: string | null;
}

export interface ObservedCandidate {
  externalId: string;
  username: string;
  /** intermediary externalId → slot. Every observed two-edge path is kept. */
  via: Map<string, IntermediaryInfo>;
  bio: { text: string | null; isPrivate: boolean; externalUrl: string | null; observedAt: string } | null;
  posts: { items: ProviderPost[]; observedAt: string } | null;
  /** Summary of the page the profile itself links to (research_link). */
  linked: { url: string; text: string; observedAt: string } | null;
  /** Public bios of a few accounts the candidate follows: weak evidence only. */
  signals: { values: string[]; observedAt: string } | null;
}

/**
 * Shared, run-wide candidate registry. Candidates only enter through an assigned
 * intermediary's real mutual list, so a tool can never act on an ID the backend didn't observe.
 */
export class CandidateRegistry {
  private byId = new Map<string, ObservedCandidate>();
  private scope = new Map<string, Set<string>>();

  constructor(private readonly clock: () => Date = () => new Date()) {}

  addObserved(workerId: string, intermediary: IntermediaryInfo, profiles: ProviderProfile[]): string[] {
    const set = this.scope.get(workerId) ?? new Set<string>();
    for (const p of profiles) {
      const c = this.byId.get(p.externalId) ?? { externalId: p.externalId, username: p.username, via: new Map(), bio: null, posts: null, linked: null, signals: null };
      c.via.set(intermediary.externalId, intermediary);
      this.byId.set(p.externalId, c);
      set.add(p.externalId);
    }
    this.scope.set(workerId, set);
    return [...set];
  }

  inScope(workerId: string, id: string): boolean {
    return this.scope.get(workerId)?.has(id) ?? false;
  }

  scopeOf(workerId: string): string[] {
    return [...(this.scope.get(workerId) ?? [])];
  }

  get(id: string) {
    return this.byId.get(id);
  }

  setBio(id: string, p: ProviderProfile) {
    const c = this.byId.get(id);
    if (c) c.bio = { text: p.bio, isPrivate: p.isPrivate, externalUrl: p.externalUrl, observedAt: this.clock().toISOString() };
  }

  setPosts(id: string, items: ProviderPost[]) {
    const c = this.byId.get(id);
    if (c) c.posts = { items, observedAt: this.clock().toISOString() };
  }

  setLinkedPage(id: string, page: { url: string; text: string }) {
    const c = this.byId.get(id);
    if (c) c.linked = { ...page, observedAt: this.clock().toISOString() };
  }

  setInterestSignals(id: string, values: string[]) {
    const c = this.byId.get(id);
    if (c) c.signals = { values, observedAt: this.clock().toISOString() };
  }

  fieldsFor(id: string): ScorableField[] {
    const c = this.byId.get(id);
    if (!c) return [];
    const fields: ScorableField[] = [
      {
        kind: "external_bio",
        sourceRef: `instagram:${id}#bio`,
        observedAt: c.bio?.observedAt ?? this.clock().toISOString(),
        values: c.bio?.text ? [c.bio.text] : [],
      },
    ];
    for (const post of c.posts?.items ?? []) {
      fields.push({
        kind: "caption",
        sourceRef: `instagram:${id}#post:${post.id}`,
        observedAt: post.takenAt ?? c.posts!.observedAt,
        values: post.caption ? [post.caption] : [],
      });
    }
    if (c.linked) fields.push({ kind: "linked_page", sourceRef: c.linked.url, observedAt: c.linked.observedAt, values: [c.linked.text] });
    if (c.signals) fields.push({ kind: "interest_signal", sourceRef: `instagram:${id}#following`, observedAt: c.signals.observedAt, values: c.signals.values });
    if (!c.posts) fields.push({ kind: "caption", sourceRef: `instagram:${id}#posts`, observedAt: this.clock().toISOString(), values: [] });
    return fields;
  }
}
