/** Postgres GuestSessionRepo over the RPCs in supabase/migrations/20261205030000_auth_profile_repo_rpc.sql. */
import { fail } from "./errors";
import type { GuestRecord, GuestSessionRepo } from "./guest";
import { first, iso, isoReq, patchOf, rows, type Rpc } from "./pg";

type GuestRow = {
  id: string; verified_contact_hash: string; verification_method: GuestRecord["verificationMethod"];
  verified_at: string | null; upgraded_profile_id: string | null; created_at: string;
};
const toGuest = (r: GuestRow): GuestRecord => ({
  id: r.id, contactHash: r.verified_contact_hash, verificationMethod: r.verification_method, verifiedAt: iso(r.verified_at),
  upgradedProfileId: r.upgraded_profile_id, createdAt: isoReq(r.created_at),
});

export class PgGuestSessionRepo implements GuestSessionRepo {
  constructor(private rpc: Rpc) {}
  async get(id: string) {
    const r = await first<GuestRow>(this.rpc, "goose_guest_get", { p_id: id });
    return r ? toGuest(r) : null;
  }
  async findByContactHash(hash: string) {
    const r = await first<GuestRow>(this.rpc, "goose_guest_by_contact", { p_hash: hash });
    return r ? toGuest(r) : null;
  }
  async findUpgradedTo(profileId: string) {
    return (await rows<GuestRow>(this.rpc, "goose_guests_upgraded_to", { p_profile: profileId })).map(toGuest);
  }
  /** Concurrent first verifications of one email: the loser gets the winner's row back. */
  async insert(g: GuestRecord) {
    const r = await first<GuestRow>(this.rpc, "goose_guest_insert", {
      p_row: {
        id: g.id, verified_contact_hash: g.contactHash, verification_method: g.verificationMethod, verified_at: g.verifiedAt,
        upgraded_profile_id: g.upgradedProfileId, created_at: g.createdAt,
      },
    });
    if (r) return toGuest(r);
    return (await this.findByContactHash(g.contactHash)) ?? fail("conflict", "guest session exists");
  }
  async update(id: string, patch: Partial<Pick<GuestRecord, "verifiedAt" | "upgradedProfileId">>) {
    const r = await first<GuestRow>(this.rpc, "goose_guest_update", {
      p_id: id, p_patch: patchOf(patch, { verifiedAt: "verified_at", upgradedProfileId: "upgraded_profile_id" }),
    });
    return r ? toGuest(r) : fail("not_found", "guest session not found");
  }
}
