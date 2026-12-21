import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  recordEntry,
  recordRequest,
  startTelemetry,
} from '../../../src/infrastructure/observability/telemetry.js';

/** Um coletor OTLP falso: guarda o corpo de cada envio de métricas. */
function fakeCollector(): Promise<{ server: Server; endpoint: string; bodies: Buffer[] }> {
  const bodies: Buffer[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      if (request.url === '/v1/metrics') bodies.push(Buffer.concat(chunks));
      response.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ server, endpoint: `http://127.0.0.1:${String(port)}`, bodies });
    });
  });
}

describe('telemetry metrics', () => {
  // Medido em 2026-10-11: os instrumentos eram criados no carregamento do módulo, antes do SDK, e a
  // API de métricas do JS os deixava no-op para sempre. Só a métrica da instrumentação HTTP chegava.
  it('exports the module metrics recorded after the SDK starts, even from a short-lived job', async () => {
    const collector = await fakeCollector();
    const telemetry = startTelemetry({
      endpoint: collector.endpoint,
      serviceName: 'telemetry-test',
      serviceVersion: 'test',
      instrumentations: [],
    });

    recordEntry('exemplo.job', 'job', 'success', 1_234);
    recordRequest('/v1/exemplo', 'GET', 200, 42);
    // O job encerra logo depois: o shutdown precisa levar o que ele registrou.
    await telemetry.shutdown();
    await new Promise<void>((resolve) =>
      collector.server.close(() => {
        resolve();
      }),
    );

    const sent = Buffer.concat(collector.bodies).toString('latin1');
    expect(telemetry.enabled).toBe(true);
    expect(sent).toContain('intelicity.entry.executions');
    expect(sent).toContain('intelicity.entry.duration');
    expect(sent).toContain('http.server.requests');
    expect(sent).toContain('exemplo.job');
  });
});
