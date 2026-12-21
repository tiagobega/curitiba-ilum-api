import type { Logger } from '../core/contracts/logger.js';

export interface GracefulShutdown {
  /** Resolve quando o processo terminou de desligar. */
  readonly done: Promise<void>;
}

/**
 * Desliga o processo no SIGTERM ou SIGINT, com prazo (ADR 0005): para de aceitar trabalho, espera o
 * que esta em andamento e fecha os recursos na ordem inversa. Estourado o prazo, sai com erro.
 */
export function handleShutdownSignals(
  service: string,
  logger: Logger,
  timeoutMs: number,
  stop: () => Promise<void>,
): GracefulShutdown {
  let resolveDone: () => void = () => undefined;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  let shutdownPromise: Promise<void> | undefined;

  const shutdown = (signal: NodeJS.Signals) => {
    shutdownPromise ??= (async () => {
      logger.info('application.stopping', { signal, service });
      const timeout = new Promise<never>((_resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error('Graceful shutdown timed out'));
        }, timeoutMs);
        timer.unref();
      });
      try {
        await Promise.race([stop(), timeout]);
        logger.info('application.stopped', { signal, service });
      } catch (error) {
        logger.error('application.shutdown_failed', {
          signal,
          service,
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        process.exitCode = 1;
      } finally {
        resolveDone();
      }
    })();
  };

  process.once('SIGTERM', () => {
    shutdown('SIGTERM');
  });
  process.once('SIGINT', () => {
    shutdown('SIGINT');
  });
  return { done };
}
