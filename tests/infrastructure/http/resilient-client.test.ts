import { DependencyUnavailableError } from '../../../src/core/errors/application-error.js';
import type { LogContext, Logger } from '../../../src/core/contracts/logger.js';
import {
  ResilientHttpClient,
  type ResilientClientOptions,
} from '../../../src/infrastructure/http/resilient-client.js';

interface LogEntry {
  level: string;
  message: string;
  context: LogContext | undefined;
}

class RecordingLogger implements Logger {
  readonly entries: LogEntry[] = [];

  debug(message: string, context?: LogContext): void {
    this.record('debug', message, context);
  }

  info(message: string, context?: LogContext): void {
    this.record('info', message, context);
  }

  warn(message: string, context?: LogContext): void {
    this.record('warn', message, context);
  }

  error(message: string, context?: LogContext): void {
    this.record('error', message, context);
  }

  messagesAt(level: string): string[] {
    return this.entries.filter((entry) => entry.level === level).map((entry) => entry.message);
  }

  private record(level: string, message: string, context: LogContext | undefined): void {
    this.entries.push({ level, message, context });
  }
}

function client(logger: Logger, overrides: Partial<ResilientClientOptions> = {}) {
  return new ResilientHttpClient({
    baseUrl: 'https://upstream.invalid',
    logger,
    dependency: 'upstream',
    // Sem espera real o teste continua exercitando o caminho de retry.
    retryDelayMs: 0,
    ...overrides,
  });
}

describe('ResilientHttpClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('retries a safe method until the upstream recovers', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('connection reset'))
      .mockResolvedValueOnce(new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await client(new RecordingLogger()).request('/resource');

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not repeat a method that is not safe to repeat', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error('connection reset'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      client(new RecordingLogger()).request('/resource', { method: 'POST' }),
    ).rejects.toBeInstanceOf(DependencyUnavailableError);
    // Um POST reenviado duplicaria a intencao de quem chamou.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('aborts the request when the upstream is slower than the timeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((_input, init) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        });
      }),
    );

    await expect(
      client(new RecordingLogger(), { timeoutMs: 10, maxAttempts: 1 }).request('/slow'),
    ).rejects.toBeInstanceOf(DependencyUnavailableError);
  });

  it('opens the circuit for error statuses, not only for thrown errors', async () => {
    // O disjuntor tratava um 503 com as tentativas esgotadas como sucesso e nunca abria.
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('unavailable', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);
    const logger = new RecordingLogger();
    const resilient = client(logger, { maxAttempts: 1, failureThreshold: 2 });

    await expect(resilient.request('/resource')).rejects.toBeInstanceOf(DependencyUnavailableError);
    await expect(resilient.request('/resource')).rejects.toBeInstanceOf(DependencyUnavailableError);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await expect(resilient.request('/resource')).rejects.toThrow(/circuit is open/);
    // A terceira chamada falha rapido: parar de tentar e o que protege a propria aplicacao.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(logger.messagesAt('warn')).toContain('http.circuit_opened');
  });

  it('lets one probe through after the open window and closes on success', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const resilient = client(new RecordingLogger(), {
      maxAttempts: 1,
      failureThreshold: 1,
      openMs: 0,
    });

    await expect(resilient.request('/resource')).rejects.toBeInstanceOf(DependencyUnavailableError);
    const response = await resilient.request('/resource');

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
