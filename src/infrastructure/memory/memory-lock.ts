import type { Lock, LockOutcome } from '../../core/contracts/lock.js';

/**
 * Lock em memoria. So protege dentro de um processo: serve a testes e a backends sem persistencia,
 * em que existe um processo so. Com mais de uma replica, use o lock da engine.
 */
export class MemoryLock implements Lock {
  private readonly held = new Map<string, number>();

  async runExclusive<T>(
    key: string,
    ttlMs: number,
    work: () => Promise<T>,
  ): Promise<LockOutcome<T>> {
    const now = Date.now();
    const expiresAt = this.held.get(key);
    if (expiresAt !== undefined && expiresAt > now) return { acquired: false };
    this.held.set(key, now + ttlMs);
    try {
      return { acquired: true, value: await work() };
    } finally {
      this.held.delete(key);
    }
  }
}
