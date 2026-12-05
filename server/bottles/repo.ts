/**
 * Bottle persistence. The in-memory repo is used by tests and dev routes; a Postgres
 * repo backed by supabase/migrations lands behind the same interface.
 */
import type { Bottle } from "@/shared/contracts";

/** A bottle row plus the server-only fields the contract `Bottle` does not expose. */
export type BottleRecord = Bottle & {
  idempotencyKey: string;
  /** Set once DeliveryService.createDeliveries succeeded. Null means a retry is still owed. */
  deliveriesCreatedAt: string | null;
  deliveryCount: number;
  /** Re-validated against the discovery run again if the delivery step has to be retried. */
  selectedCandidateRowIds: string[];
};

export interface BottleRepo {
  insert(record: BottleRecord): Promise<BottleRecord>;
  get(id: string): Promise<BottleRecord | null>;
  findByIdempotencyKey(senderId: string, key: string): Promise<BottleRecord | null>;
  listBySender(senderId: string): Promise<BottleRecord[]>;
  /**
   * Conditional update: applies `patch` only if the row's status is still `fromStatus`.
   * Returns the updated row, or null if another writer got there first. This is what
   * keeps `bottle.expired` / `bottle.withdrawn` from being emitted twice.
   * A Postgres repo must implement active→expired / active→withdrawn with `expire_due_bottles`
   * / `withdraw_bottle` (migration 20261205010000) so open forward requests and links are revoked
   * in the same transaction.
   */
  transition(id: string, fromStatus: Bottle["status"], patch: Partial<BottleRecord>): Promise<BottleRecord | null>;
  update(id: string, patch: Partial<BottleRecord>): Promise<BottleRecord>;
  /** Active bottles whose expiry is at or before `now`. */
  listDue(now: Date): Promise<BottleRecord[]>;
}

export class InMemoryBottleRepo implements BottleRepo {
  private rows = new Map<string, BottleRecord>();

  async insert(record: BottleRecord) {
    if (this.rows.has(record.id)) throw new Error(`duplicate bottle id ${record.id}`);
    const clash = await this.findByIdempotencyKey(record.senderId, record.idempotencyKey);
    if (clash) throw new Error("duplicate idempotency key");
    this.rows.set(record.id, { ...record });
    return { ...record };
  }

  async get(id: string) {
    const r = this.rows.get(id);
    return r ? { ...r } : null;
  }

  async findByIdempotencyKey(senderId: string, key: string) {
    for (const r of this.rows.values()) if (r.senderId === senderId && r.idempotencyKey === key) return { ...r };
    return null;
  }

  async listBySender(senderId: string) {
    return [...this.rows.values()]
      .filter((r) => r.senderId === senderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({ ...r }));
  }

  async transition(id: string, fromStatus: Bottle["status"], patch: Partial<BottleRecord>) {
    const r = this.rows.get(id);
    if (!r || r.status !== fromStatus) return null;
    const next = { ...r, ...patch, id: r.id };
    this.rows.set(id, next);
    return { ...next };
  }

  async update(id: string, patch: Partial<BottleRecord>) {
    const r = this.rows.get(id);
    if (!r) throw new Error(`unknown bottle ${id}`);
    const next = { ...r, ...patch, id: r.id };
    this.rows.set(id, next);
    return { ...next };
  }

  async listDue(now: Date) {
    return [...this.rows.values()].filter((r) => r.status === "active" && r.expiresAt !== null && new Date(r.expiresAt) <= now).map((r) => ({ ...r }));
  }
}
