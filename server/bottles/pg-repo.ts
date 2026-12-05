/**
 * Postgres BottleRepo over the RPCs in migration 20261205020000.
 * In production pass the service-role Supabase client's `rpc`; tests pass a PGlite-backed one.
 * Server-only: never construct this with the anon key.
 */
import type { BottleRecord, BottleRepo } from "./repo";

export type RpcResult = { data: unknown; error: { message: string } | null };
/** Structurally compatible with `supabaseClient.rpc.bind(supabaseClient)`. */
export type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult>;

type Row = {
  id: string; sender_id: string; body: string; audience_spec: { description?: string } | null; discovery_run_id: string | null;
  created_at: string; released_at: string | null; expires_at: string | null; withdrawn_at: string | null;
  status: BottleRecord["status"]; idempotency_key: string; deliveries_created_at: string | null; delivery_count: number;
  selected_candidate_row_ids: string[] | null;
};

const iso = (v: string | Date | null) => (v === null ? null : new Date(v).toISOString());

export function rowToRecord(r: Row): BottleRecord {
  return {
    id: r.id, senderId: r.sender_id, body: r.body, audienceDescription: r.audience_spec?.description ?? "",
    discoveryRunId: r.discovery_run_id, createdAt: iso(r.created_at)!, releasedAt: iso(r.released_at), expiresAt: iso(r.expires_at),
    withdrawnAt: iso(r.withdrawn_at), status: r.status, idempotencyKey: r.idempotency_key,
    deliveriesCreatedAt: iso(r.deliveries_created_at), deliveryCount: r.delivery_count, selectedCandidateRowIds: r.selected_candidate_row_ids ?? [],
  };
}

export class PgBottleRepo implements BottleRepo {
  constructor(private rpc: Rpc) {}

  private async rows(fn: string, args: Record<string, unknown>): Promise<BottleRecord[]> {
    const { data, error } = await this.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    const list = Array.isArray(data) ? data : data ? [data] : [];
    return (list as Row[]).map(rowToRecord);
  }

  async insert(r: BottleRecord) {
    const [row] = await this.rows("goose_bottle_insert", {
      p_id: r.id, p_sender: r.senderId, p_body: r.body, p_audience_spec: { description: r.audienceDescription },
      p_discovery_run: r.discoveryRunId, p_created_at: r.createdAt, p_released_at: r.releasedAt, p_expires_at: r.expiresAt,
      p_idempotency_key: r.idempotencyKey, p_selected: r.selectedCandidateRowIds, p_delivery_count: r.deliveryCount,
    });
    if (!row) throw new Error("duplicate idempotency key");
    return row;
  }

  async get(id: string) {
    return (await this.rows("goose_bottle_get", { p_id: id }))[0] ?? null;
  }

  async findByIdempotencyKey(senderId: string, key: string) {
    return (await this.rows("goose_bottle_by_key", { p_sender: senderId, p_key: key }))[0] ?? null;
  }

  async listBySender(senderId: string) {
    return this.rows("goose_bottles_of", { p_sender: senderId });
  }

  async transition(id: string, fromStatus: BottleRecord["status"], patch: Partial<BottleRecord>) {
    if (!patch.status) throw new Error("transition needs a target status");
    const now = patch.withdrawnAt ?? new Date().toISOString();
    return (await this.rows("goose_bottle_transition", { p_id: id, p_from: fromStatus, p_to: patch.status, p_now: now }))[0] ?? null;
  }

  async update(id: string, patch: Partial<BottleRecord>) {
    const keys = Object.keys(patch).filter((k) => k !== "deliveriesCreatedAt" && k !== "deliveryCount");
    if (keys.length) throw new Error(`PgBottleRepo.update only records delivery setup (got ${keys.join(", ")})`);
    const current = await this.get(id);
    if (!current) throw new Error(`unknown bottle ${id}`);
    const [row] = await this.rows("goose_bottle_mark_delivered", {
      p_id: id, p_at: patch.deliveriesCreatedAt ?? current.deliveriesCreatedAt, p_count: patch.deliveryCount ?? current.deliveryCount,
    });
    return row;
  }

  async listDue(now: Date) {
    return this.rows("goose_bottles_due", { p_now: now.toISOString() });
  }
}
