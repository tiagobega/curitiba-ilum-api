export interface ReadinessProbe {
  readonly name: string;
  check(): Promise<void>;
}

export type ReadinessCheckStatus = 'up' | 'down';

export interface ReadinessCheckResult {
  readonly name: string;
  readonly status: ReadinessCheckStatus;
}

export interface ReadinessReport {
  readonly status: 'ready' | 'not_ready';
  readonly checks: readonly ReadinessCheckResult[];
}

export interface Readiness {
  inspect(): Promise<ReadinessReport>;
}
