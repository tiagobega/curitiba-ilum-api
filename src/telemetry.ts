/**
 * Ponto de entrada da telemetria, feito para ser carregado com `node --import ./dist/telemetry.js`.
 *
 * Em ESM, a instrumentacao automatica so cobre um modulo se o SDK subir antes dele ser importado.
 * Carregar este arquivo por `--import` garante isso. Sem a flag nada quebra: o composition root
 * chama o mesmo `startTelemetry`, que e idempotente, apenas com cobertura menor de instrumentacao.
 */
import type { Instrumentation } from '@opentelemetry/instrumentation';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { FastifyOtelInstrumentation } from '@fastify/otel';
import { startTelemetry } from './infrastructure/observability/telemetry.js';

// O `fetch` do Node usa o undici, nao o modulo `http`: sem esta instrumentacao, as chamadas do
// cliente resiliente nao aparecem como spans filhos.
export const instrumentations: Instrumentation[] = [
  new HttpInstrumentation(),
  new UndiciInstrumentation(),
];
instrumentations.push(new FastifyOtelInstrumentation({ registerOnInitialization: true }));

export const telemetry = startTelemetry({
  endpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
  serviceName: process.env.SERVICE_NAME ?? 'curitiba-ilum-api',
  serviceVersion: process.env.SERVICE_VERSION ?? '0.1.0',
  instrumentations,
});
