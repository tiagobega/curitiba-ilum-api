import { ResilientHttpClient } from '../../../src/infrastructure/http/resilient-client.js';

const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const makeClient = (retryDelayMs = 0) =>
  new ResilientHttpClient({
    baseUrl: 'https://upstream.invalid',
    dependency: 'test',
    logger,
    timeoutMs: 1000,
    retryDelayMs,
    maxAttempts: 3,
    failureThreshold: 1,
  });

describe('HTTP caller cancellation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('does not start an already cancelled request', async () => {
    const controller = new AbortController();
    const reason = new Error('Caller stopped');
    controller.abort(reason);
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    await expect(makeClient().request('/test', { signal: controller.signal })).rejects.toBe(reason);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('aborts the active request without retrying or opening the circuit', async () => {
    const controller = new AbortController();
    const reason = new Error('Caller stopped');
    let started: (() => void) | undefined;
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    const fetchMock = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => {
              const reason: unknown = init.signal?.reason;
              reject(reason instanceof Error ? reason : new Error('Request cancelled'));
            },
            {
              once: true,
            },
          );
          started?.();
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = makeClient();
    const result = client.request('/test', { signal: controller.signal });
    const rejected = expect(result).rejects.toBe(reason);
    await ready;
    controller.abort(reason);
    await rejected;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockResolvedValueOnce(new Response('ok'));
    await expect(client.request('/test')).resolves.toHaveProperty('status', 200);
  });

  it('interrupts backoff instead of starting another attempt', async () => {
    const controller = new AbortController();
    const reason = new Error('Caller stopped');
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error('Connection reset'));
    vi.stubGlobal('fetch', fetchMock);
    const result = makeClient(10_000).request('/test', { signal: controller.signal });
    const rejected = expect(result).rejects.toBeDefined();
    await new Promise<void>((resolve) => setImmediate(resolve));
    controller.abort(reason);
    await rejected;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
