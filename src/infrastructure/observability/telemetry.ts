import { metrics, trace } from '@opentelemetry/api';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import type { Instrumentation } from '@opentelemetry/instrumentation';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';

export interface TelemetryOptions {
  readonly endpoint: string | undefined;
  readonly serviceName: string;
  readonly serviceVersion: string;
  readonly instrumentations: readonly Instrumentation[];
}

export interface Telemetry {
  readonly enabled: boolean;
  shutdown(): Promise<void>;
}

/**
 * Sobe o SDK somente quando existe um destino OTLP configurado.
 *
 * Sem `endpoint`, nada e iniciado: o backend corporativo de telemetria ainda nao foi escolhido, e um
 * exportador apontando para lugar nenhum so gastaria CPU e poluiria o log com falha de conexao.
 */
let started: Telemetry | undefined;

export function startTelemetry(options: TelemetryOptions): Telemetry {
  // Idempotente: o bootstrap por `--import` e o composition root podem chamar os dois, e o segundo
  // reaproveita o SDK ja iniciado em vez de criar um exportador duplicado.
  if (started) return started;
  if (!options.endpoint) {
    started = { enabled: false, shutdown: () => Promise.resolve() };
    return started;
  }

  const sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: options.serviceName,
      [ATTR_SERVICE_VERSION]: options.serviceVersion,
    }),
    traceExporter: new OTLPTraceExporter({ url: `${options.endpoint}/v1/traces` }),
    // Traces mostram um pedido; metricas mostram a taxa. Alerta se faz sobre a segunda.
    metricReaders: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter({ url: `${options.endpoint}/v1/metrics` }),
      }),
    ],
    instrumentations: [...options.instrumentations],
  });
  sdk.start();
  // Os instrumentos criados antes do SDK sao no-op para sempre: a API de metricas do JS nao tem o
  // proxy que a de traces tem. Recriados aqui, passam a exportar.
  instruments = createInstruments();

  started = { enabled: true, shutdown: () => sdk.shutdown() };
  return started;
}

/** Identificadores do span ativo, para os logs apontarem para o trace correspondente. */
export function currentTraceContext(): { traceId?: string; spanId?: string } {
  const span = trace.getActiveSpan();
  if (!span) return {};
  const context = span.spanContext();
  return { traceId: context.traceId, spanId: context.spanId };
}

/**
 * Marca a correlacao de negocio no span ativo, para o trace ser encontravel por ela.
 * Os dois identificadores continuam distintos: um e tecnico, o outro e do dominio.
 */
export function annotateCorrelation(correlationId: string): void {
  trace.getActiveSpan()?.setAttribute('correlation_id', correlationId);
}

/**
 * Metricas RED da borda: taxa, erro e duracao. Sao as tres que sustentam alerta util.
 *
 * A rota entra como atributo normalizado, nunca a URL concreta: `/pedidos/:id` e uma serie,
 * `/pedidos/123` seriam milhoes e derrubariam o backend de metricas.
 */
function createInstruments() {
  const meter = metrics.getMeter('http.server');
  const entryMeter = metrics.getMeter('intelicity.entry');
  return {
    requestCount: meter.createCounter('http.server.requests', {
      description: 'Requests handled, by normalized route and status class.',
    }),
    requestDuration: meter.createHistogram('http.server.duration', {
      description: 'Request duration in milliseconds, by normalized route.',
      unit: 'ms',
    }),
    entryCount: entryMeter.createCounter('intelicity.entry.executions', {
      description: 'Executions of module entries, by entry, kind and outcome.',
    }),
    entryDuration: entryMeter.createHistogram('intelicity.entry.duration', {
      description: 'Execution duration of module entries in milliseconds.',
      unit: 'ms',
    }),
  };
}

/**
 * No-op ate o `startTelemetry` subir o SDK, que os recria. Medidor obtido no carregamento do modulo,
 * antes do SDK, nunca exportaria nada (medido em 2026-10-11: so a metrica da instrumentacao HTTP
 * chegava ao coletor).
 */
let instruments = createInstruments();

export function recordRequest(
  route: string,
  method: string,
  statusCode: number,
  durationMs: number,
): void {
  const attributes = { route, method, status_class: `${String(Math.floor(statusCode / 100))}xx` };
  instruments.requestCount.add(1, attributes);
  instruments.requestDuration.record(durationMs, attributes);
}
/**
 * Metricas de cada entrada de modulo (worker, job, rota de evento): quantas execucoes, com que
 * resultado e em quanto tempo. O atributo `entry` e o nome `<modulo>.<entrada>` (ADR 0019): uma
 * serie por entrada, nunca por mensagem.
 */

export type EntryKind = 'worker' | 'job' | 'gateway';
export type EntryOutcome = 'success' | 'failure' | 'skipped' | 'duplicate';

export function recordEntry(
  entry: string,
  kind: EntryKind,
  outcome: EntryOutcome,
  durationMs: number,
): void {
  const attributes = { entry, kind, outcome };
  instruments.entryCount.add(1, attributes);
  instruments.entryDuration.record(durationMs, attributes);
}

/** Marca a entrada no span ativo, para o trace ser filtravel por ela. */
export function annotateEntry(entry: string): void {
  trace.getActiveSpan()?.setAttribute('intelicity.entry', entry);
}
