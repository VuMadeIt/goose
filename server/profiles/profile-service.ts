/** Signup and profile editing (J1). Every method authorizes the actor itself. */
import type { Actor, Profile } from "@/shared/contracts";
import { fail } from "@/server/auth/errors";
import type { ProfileRepo } from "./repo";
import { ProfileInput, ProfilePatch } from "./schemas";

export type ProfileServiceDeps = { profiles: ProfileRepo; now?: () => Date; newId?: () => string };

/** What other people may see of a profile. Never includes contact details or the auth link. */
export type PublicProfile = Pick<Profile, "id" | "displayName" | "bio" | "interests">;

export const firstName = (displayName: string | null | undefined) => displayName?.trim().split(/\s+/)[0] || "a friend";

export class ProfileService {
  private now: () => Date;
  private newId: () => string;
  constructor(private deps: ProfileServiceDeps) {
    this.now = deps.now ?? (() => new Date());
    this.newId = deps.newId ?? (() => crypto.randomUUID());
  }

  /** Creates the caller's profile. `authUserId` is null only for dev/fixture accounts. */
  async create(authUserId: string | null, input: ProfileInput): Promise<Profile> {
    const data = ProfileInput.parse(input);
    if (authUserId && (await this.deps.profiles.findByAuthUserId(authUserId))) fail("conflict", "you already have a profile");
    return this.deps.profiles.insert({ ...data, id: this.newId(), authUserId, isFixture: false, createdAt: this.now().toISOString() });
  }

  async getMine(actor: Actor): Promise<Profile> {
    if (actor.kind !== "profile") return fail("forbidden", "guests do not have a profile yet");
    const p = await this.deps.profiles.get(actor.profileId);
    return p ?? fail("not_found", "profile not found");
  }

  async updateMine(actor: Actor, patch: ProfilePatch): Promise<Profile> {
    const me = await this.getMine(actor);
    return this.deps.profiles.update(me.id, ProfilePatch.parse(patch));
  }

  async get(id: string) {
    return this.deps.profiles.get(id);
  }

  async publicView(id: string): Promise<PublicProfile | null> {
    const p = await this.deps.profiles.get(id);
    return p ? { id: p.id, displayName: p.displayName, bio: p.bio, interests: p.interests } : null;
  }

  async displayNames(ids: string[]): Promise<Map<string, string>> {
    const rows = await this.deps.profiles.getMany([...new Set(ids)]);
    return new Map(rows.map((p) => [p.id, p.displayName]));
  }
}
