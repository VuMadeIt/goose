/** Hard caps per discovery run (spec §5.2). Config may lower these, never raise them. */
import { DISCOVERY_LIMITS as L } from "@/shared/contracts";

/** Hard upper limits (AGENTS.md), sourced from shared/contracts. Config may lower, never raise. */
export const HARD_CAPS = {
  intermediaries: L.maxIntermediaries,
  providerRequests: L.providerRequestsPerRun,
  firstDegreeBios: L.firstDegreeBioLookups,
  secondDegreeBios: L.secondDegreeBioLookups,
  mediaPages: L.mediaPages,
  interestSignalPages: L.interestSignalPages,
  linkedPageReads: L.linkedPageReads,
  toolRoundsPerWorker: L.toolRoundsPerWorker,
  deadlineMs: L.deadlineMs,
} as const;

export type BudgetLimits = { -readonly [K in keyof typeof HARD_CAPS]: number };
export type BudgetCounter = Exclude<keyof BudgetLimits, "intermediaries" | "toolRoundsPerWorker" | "deadlineMs">;

export function resolveLimits(overrides: Partial<BudgetLimits> = {}): BudgetLimits {
  const out = { ...HARD_CAPS } as BudgetLimits;
  for (const [k, v] of Object.entries(overrides) as [keyof BudgetLimits, number | undefined][]) {
    if (v === undefined || !Number.isFinite(v) || v < 0) continue;
    out[k] = Math.min(v, HARD_CAPS[k]);
  }
  return out;
}

export interface LedgerEntry {
  id: number;
  workerId: string | null;
  endpoint: string;
  counter: BudgetCounter | null;
  reservedAt: number;
  completedAt: number | null;
  statusCode: number | null;
  billable: boolean;
  cacheHit: boolean;
}

export interface Reservation {
  readonly entryId: number;
}

/**
 * Atomic per-run request ledger (`provider_requests`). JS runs reservation synchronously, so
 * concurrent workers can't both take the last slot. Every provider call, retry and page reserves.
 */
export class BudgetLedger {
  private entries: LedgerEntry[] = [];
  private counters = new Map<BudgetCounter, number>();
  private perWorkerQuota = new Map<string, Partial<Record<BudgetCounter, number>>>();
  private perWorkerUsed = new Map<string, Map<BudgetCounter, number>>();
  private nextId = 1;
  private deniedListeners: ((limit: BudgetCounter | "deadline") => void)[] = [];
  readonly startedAt: number;

  constructor(
    readonly limits: BudgetLimits,
    private readonly clock: () => number = Date.now,
  ) {
    this.startedAt = clock();
  }

  /** Split a counter across workers so one worker can't drain the whole run allowance. */
  allocate(workerIds: string[], counter: BudgetCounter, total?: number): void {
    const remaining = Math.min(this.remaining(counter), total ?? Infinity);
    const base = Math.floor(remaining / Math.max(1, workerIds.length));
    let extra = remaining - base * workerIds.length;
    for (const w of workerIds) {
      const q = this.perWorkerQuota.get(w) ?? {};
      q[counter] = base + (extra-- > 0 ? 1 : 0);
      this.perWorkerQuota.set(w, q);
    }
  }

  remaining(counter: BudgetCounter): number {
    return Math.max(0, this.limits[counter] - (this.counters.get(counter) ?? 0));
  }

  deadlineAt(): number {
    return this.startedAt + this.limits.deadlineMs;
  }

  pastDeadline(): boolean {
    return this.clock() >= this.deadlineAt();
  }

  /**
   * Reserve one provider request (and optionally one unit of an enrichment counter).
   * Returns null when any cap, the worker quota or the deadline would be exceeded.
   */
  /** Called when a run-wide cap (not a per-worker quota) denies a reservation. */
  onDenied(fn: (limit: BudgetCounter | "deadline") => void): void {
    this.deniedListeners.push(fn);
  }

  reserve(opts: { endpoint: string; workerId?: string | null; counter?: BudgetCounter | null }): Reservation | { denied: BudgetCounter | "deadline" } {
    const deny = (limit: BudgetCounter | "deadline", global = true) => {
      if (global) for (const fn of this.deniedListeners) fn(limit);
      return { denied: limit };
    };
    if (this.pastDeadline()) return deny("deadline");
    if (this.remaining("providerRequests") <= 0) return deny("providerRequests");
    const counter = opts.counter ?? null;
    const workerId = opts.workerId ?? null;
    if (counter) {
      if (this.remaining(counter) <= 0) return deny(counter);
      if (workerId) {
        const quota = this.perWorkerQuota.get(workerId)?.[counter];
        const used = this.perWorkerUsed.get(workerId)?.get(counter) ?? 0;
        if (quota !== undefined && used >= quota) return deny(counter, false);
      }
    }
    this.bump("providerRequests");
    if (counter) {
      this.bump(counter);
      if (workerId) {
        const m = this.perWorkerUsed.get(workerId) ?? new Map();
        m.set(counter, (m.get(counter) ?? 0) + 1);
        this.perWorkerUsed.set(workerId, m);
      }
    }
    const entry: LedgerEntry = {
      id: this.nextId++,
      workerId,
      endpoint: opts.endpoint,
      counter,
      reservedAt: this.clock(),
      completedAt: null,
      statusCode: null,
      billable: true,
      cacheHit: false,
    };
    this.entries.push(entry);
    return { entryId: entry.id };
  }

  complete(r: Reservation, result: { statusCode: number | null; billable: boolean }): void {
    const e = this.entries.find((x) => x.id === r.entryId);
    if (!e || e.completedAt !== null) return;
    e.completedAt = this.clock();
    e.statusCode = result.statusCode;
    e.billable = result.billable;
  }

  /** Cache hits cost nothing; they are logged so usage stays honest. */
  recordCacheHit(endpoint: string, workerId: string | null = null): void {
    this.entries.push({
      id: this.nextId++,
      workerId,
      endpoint,
      counter: null,
      reservedAt: this.clock(),
      completedAt: this.clock(),
      statusCode: null,
      billable: false,
      cacheHit: true,
    });
  }

  usage() {
    const real = this.entries.filter((e) => !e.cacheHit);
    return {
      providerRequests: real.length,
      billableProviderRequests: real.filter((e) => e.billable).length,
      cacheHits: this.entries.length - real.length,
    };
  }

  snapshot(): readonly LedgerEntry[] {
    return this.entries;
  }

  private bump(c: BudgetCounter) {
    this.counters.set(c, (this.counters.get(c) ?? 0) + 1);
  }
}

export const isReservation = (x: Reservation | { denied: unknown }): x is Reservation => "entryId" in x;
