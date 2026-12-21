import { DependencyUnavailableError } from '../../core/errors/application-error.js';
import { setTimeout as delay } from 'node:timers/promises';
import type { Logger } from '../../core/contracts/logger.js';
import { currentCorrelationId } from '../observability/correlation-context.js';

export interface ResilientClientOptions {
  readonly baseUrl: string;
  readonly logger: Logger;
  /** Nome da dependencia nos logs e no erro. Use o nome do servico, nao a URL. */
  readonly dependency: string;
  readonly timeoutMs?: number;
  readonly maxAttempts?: number;
  readonly retryDelayMs?: number;
  /** Falhas consecutivas antes de abrir o circuito. */
  readonly failureThreshold?: number;
  /** Tempo com o circuito aberto antes de deixar passar uma tentativa de sondagem. */
  readonly openMs?: number;
}

/** Metodos sem efeito colateral. Repetir um POST pode duplicar a intencao do chamador. */
const RETRIABLE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const RETRIABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

/**
 * Cliente HTTP com timeout obrigatorio, retry limitado e disjuntor.
 *
 * Chamada sincrona entre servicos sem timeout e o que trava conexoes e derruba servico em cascata:
 * a dependencia lenta vira indisponibilidade propria. O mesmo cuidado que o consumer ja tem com a
 * fila precisa existir aqui.
 */
export class ResilientHttpClient {
  private consecutiveFailures = 0;
  private openedAt: number | undefined;

  private readonly timeoutMs: number;
  private readonly maxAttempts: number;
  private readonly retryDelayMs: number;
  private readonly failureThreshold: number;
  private readonly openMs: number;

  constructor(private readonly options: ResilientClientOptions) {
    this.timeoutMs = options.timeoutMs ?? 5_000;
    this.maxAttempts = options.maxAttempts ?? 3;
    this.retryDelayMs = options.retryDelayMs ?? 200;
    this.failureThreshold = options.failureThreshold ?? 5;
    this.openMs = options.openMs ?? 30_000;
  }

  async request(path: string, init: RequestInit = {}): Promise<Response> {
    init.signal?.throwIfAborted();
    const method = (init.method ?? 'GET').toUpperCase();
    // So repete o que e seguro repetir. Um POST reenviado duplica a intencao de quem chamou.
    const attempts = RETRIABLE_METHODS.has(method) ? this.maxAttempts : 1;

    if (this.circuitIsOpen()) {
      throw new DependencyUnavailableError(
        `${this.options.dependency} is unavailable: circuit is open.`,
      );
    }

    let lastError: unknown;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      init.signal?.throwIfAborted();
      try {
        const response = await this.send(path, init, method);
        if (RETRIABLE_STATUS.has(response.status)) {
          // Status retriable esgotado tambem e falha de dependencia: cair em recordSuccess()
          // aqui devolveria um 503 como se fosse sucesso e o disjuntor nunca abriria.
          lastError = new Error(`upstream responded ${String(response.status)}`);
          if (attempt < attempts) {
            await response.body?.cancel();
            await this.wait(attempt, init.signal);
            continue;
          }
          break;
        }
        this.recordSuccess();
        return response;
      } catch (error) {
        init.signal?.throwIfAborted();
        lastError = error;
        if (attempt >= attempts) break;
        await this.wait(attempt, init.signal);
      }
    }

    this.recordFailure();
    throw new DependencyUnavailableError(`${this.options.dependency} did not answer in time.`, {
      cause: lastError,
    });
  }

  private async send(path: string, init: RequestInit, method: string): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);
    const correlationId = currentCorrelationId();
    // Headers normaliza objeto, array e instancia; espalhar init.headers quebraria nos dois ultimos.
    const headers = new Headers(init.headers);
    if (correlationId !== undefined) {
      // A correlacao atravessa a chamada sincrona pelo mesmo cabecalho que a borda ja aceita.
      headers.set('x-request-id', correlationId);
    }
    try {
      return await fetch(new URL(path, this.options.baseUrl), {
        ...init,
        method,
        signal:
          init.signal == null
            ? controller.signal
            : AbortSignal.any([init.signal, controller.signal]),
        headers,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private circuitIsOpen(): boolean {
    if (this.openedAt === undefined) return false;
    if (Date.now() - this.openedAt < this.openMs) return true;
    // Meio aberto: deixa uma tentativa passar para descobrir se a dependencia voltou.
    this.openedAt = undefined;
    return false;
  }

  private recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.openedAt = undefined;
  }

  private recordFailure(): void {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.failureThreshold && this.openedAt === undefined) {
      this.openedAt = Date.now();
      // Parar de tentar e o que impede a dependencia degradada de virar fila de conexoes aqui.
      this.options.logger.warn('http.circuit_opened', {
        dependency: this.options.dependency,
        failures: this.consecutiveFailures,
      });
    }
  }

  private wait(attempt: number, signal?: AbortSignal | null): Promise<void> {
    // Espera crescente com ruido, para N replicas nao repetirem em uniso.
    const backoff = this.retryDelayMs * 2 ** (attempt - 1);
    const jitter = Math.random() * this.retryDelayMs;
    return delay(backoff + jitter, undefined, { signal: signal ?? undefined });
  }
}
