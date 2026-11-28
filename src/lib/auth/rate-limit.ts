// In-memory login throttling: progressive lockout per key (username or IP).
// LIMITATION: state is per server instance and lost on restart. Acceptable while
// maxInstances is 1; move to Firestore with the data layer (feature/firestore-data).
export interface LimitConfig {
  maxFailures: number;
  windowMs: number;
  lockMs: number;
}

interface Entry {
  failures: number;
  windowStart: number;
  lockedUntil: number;
}

export class FailureLimiter {
  private entries = new Map<string, Entry>();
  constructor(private cfg: LimitConfig, private now: () => number = Date.now) {}

  /** Returns ms until unlock, or 0 when the key may try. */
  lockedFor(key: string): number {
    const e = this.entries.get(key);
    if (!e) return 0;
    const remaining = e.lockedUntil - this.now();
    return remaining > 0 ? remaining : 0;
  }

  recordFailure(key: string): void {
    const t = this.now();
    let e = this.entries.get(key);
    if (!e || t - e.windowStart > this.cfg.windowMs) {
      e = { failures: 0, windowStart: t, lockedUntil: 0 };
    }
    e.failures += 1;
    if (e.failures >= this.cfg.maxFailures) e.lockedUntil = t + this.cfg.lockMs;
    this.entries.set(key, e);
    if (this.entries.size > 10_000) this.prune();
  }

  recordSuccess(key: string): void {
    this.entries.delete(key);
  }

  private prune(): void {
    const t = this.now();
    for (const [k, e] of this.entries) {
      if (e.lockedUntil < t && t - e.windowStart > this.cfg.windowMs) this.entries.delete(k);
    }
  }
}

export const userLimiter = new FailureLimiter({ maxFailures: 5, windowMs: 15 * 60_000, lockMs: 15 * 60_000 });
export const ipLimiter = new FailureLimiter({ maxFailures: 30, windowMs: 15 * 60_000, lockMs: 15 * 60_000 });
