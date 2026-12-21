import type { LogContext, Logger } from '../../core/contracts/logger.js';
import { currentCorrelationId, currentEntry } from './correlation-context.js';
import { currentTraceContext } from './telemetry.js';

const REDACTED_EXACT_KEYS = new Set(['cpf', 'rg']);
const REDACTED_KEY_FRAGMENTS = [
  'authorization',
  'cookie',
  'credential',
  'document',
  'password',
  'passwd',
  'secret',
  'token',
  'apikey',
];

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replaceAll(/[^a-z0-9]/g, '');
  return (
    REDACTED_EXACT_KEYS.has(normalized) ||
    REDACTED_KEY_FRAGMENTS.some((fragment) => normalized.includes(fragment))
  );
}

function sanitizeValue(value: unknown, seen: WeakSet<object>): unknown {
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, seen));
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);
  return Object.fromEntries(
    Object.entries(value).map(([key, nestedValue]) => [
      key,
      isSensitiveKey(key) ? '[REDACTED]' : sanitizeValue(nestedValue, seen),
    ]),
  );
}

function sanitize(context: LogContext = {}): LogContext {
  return sanitizeValue(context, new WeakSet()) as LogContext;
}

export class ConsoleLogger implements Logger {
  constructor(private readonly service: string) {}

  debug(message: string, context?: LogContext): void {
    this.write('debug', message, context);
  }

  info(message: string, context?: LogContext): void {
    this.write('info', message, context);
  }

  warn(message: string, context?: LogContext): void {
    this.write('warn', message, context);
  }

  error(message: string, context?: LogContext): void {
    this.write('error', message, context);
  }

  private write(level: string, message: string, context?: LogContext): void {
    // traceId/spanId apontam para o trace tecnico; correlationId identifica a intencao de negocio.
    // Os dois convivem porque respondem perguntas diferentes durante um incidente.
    const { traceId, spanId } = currentTraceContext();
    const correlationId = currentCorrelationId();
    const entry = currentEntry();
    process.stdout.write(
      `${JSON.stringify({
        timestamp: new Date().toISOString(),
        level,
        service: this.service,
        message,
        ...(traceId === undefined ? {} : { traceId, spanId }),
        ...(correlationId === undefined ? {} : { correlationId }),
        ...(entry === undefined ? {} : { entry }),
        ...sanitize(context),
      })}\n`,
    );
  }
}
