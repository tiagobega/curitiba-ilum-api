import type {
  Readiness,
  ReadinessCheckResult,
  ReadinessProbe,
  ReadinessReport,
} from '../../core/contracts/readiness.js';

function withTimeout(operation: Promise<void>, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Readiness probe timed out'));
    }, timeoutMs);
    timer.unref();
    operation.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error('Readiness probe failed'));
      },
    );
  });
}

export class ReadinessService implements Readiness {
  constructor(
    private readonly probes: readonly ReadinessProbe[] = [],
    private readonly timeoutMs = 1_000,
  ) {
    if (timeoutMs <= 0) throw new Error('Readiness timeout must be positive');
    const names = probes.map(({ name }) => name);
    if (new Set(names).size !== names.length) {
      throw new Error('Readiness probe names must be unique');
    }
  }

  async inspect(): Promise<ReadinessReport> {
    const checks = await Promise.all(this.probes.map((probe) => this.inspectProbe(probe)));
    return {
      status: checks.every(({ status }) => status === 'up') ? 'ready' : 'not_ready',
      checks,
    };
  }

  private async inspectProbe(probe: ReadinessProbe): Promise<ReadinessCheckResult> {
    try {
      await withTimeout(probe.check(), this.timeoutMs);
      return { name: probe.name, status: 'up' };
    } catch {
      return { name: probe.name, status: 'down' };
    }
  }
}
