import { randomUUID } from 'node:crypto';
import { DependencyUnavailableError } from '../core/errors/application-error.js';
import type { Clock } from '../core/contracts/clock.js';
import type { EventBus } from '../core/contracts/event-bus.js';
import type { IdGenerator } from '../core/contracts/id-generator.js';
import { loadEnvironment } from '../infrastructure/config/environment.js';
import { EventDispatcher, LocalEventTransport } from '../infrastructure/events/event-dispatcher.js';
import { InMemoryEventBus, OutboxEventBus } from '../infrastructure/events/event-buses.js';
import { OutboxRelay } from '../infrastructure/events/outbox-relay.js';
import { instrumentations } from '../telemetry.js';
import { startTelemetry } from '../infrastructure/observability/telemetry.js';
import { ConsoleLogger } from '../infrastructure/observability/console-logger.js';
import { ReadinessService } from '../infrastructure/observability/readiness.js';
import { Lifecycle } from './lifecycle.js';
import { PostgresDatabase } from '../infrastructure/persistence/postgres/connection.js';
import {
  PostgresIdempotencyStore,
  PostgresLock,
  PostgresOutboxStore,
} from '../infrastructure/persistence/postgres/platform-stores.js';
import { DocsBasicAuthenticationVerifier } from '../infrastructure/auth/docs/verifier.js';
import { BasicAuthenticationVerifier } from '../infrastructure/auth/basic/verifier.js';

/**
 * O composition root: o unico lugar que conhece todas as implementacoes. Cria cada peca uma vez, no
 * boot, e entrega aos modulos (`modules.ts`) e aos servicos (`run-*.ts`). Ver docs/padroes/02.
 */
export function createContainer() {
  const environment = loadEnvironment();
  const logger = new ConsoleLogger(environment.SERVICE_NAME);
  const lifecycle = new Lifecycle();
  const clock: Clock = { now: () => new Date() };
  const ids: IdGenerator = { generate: () => randomUUID() };
  // Idempotente: se o processo subiu com `--import ./dist/telemetry.js`, aqui apenas reaproveita.
  const telemetry = startTelemetry({
    endpoint: environment.OTEL_EXPORTER_OTLP_ENDPOINT,
    serviceName: environment.SERVICE_NAME,
    serviceVersion: environment.SERVICE_VERSION,
    instrumentations,
  });
  lifecycle.registerShutdown('telemetry', () => telemetry.shutdown());
  // Assinantes de evento deste processo: o relay sem broker e a entrega em memoria chegam aqui.
  const dispatcher = new EventDispatcher();

  const database = new PostgresDatabase(
    { connectionString: environment.DATABASE_URL, poolMax: environment.DATABASE_POOL_MAX },
    logger,
  );
  const outbox = new PostgresOutboxStore(database);
  const idempotency = new PostgresIdempotencyStore(database);
  const lock = new PostgresLock(database);
  // Registrado depois da telemetria, fecha antes dela: o shutdown percorre em ordem inversa.
  lifecycle.registerShutdown('postgres', () => database.close());
  const { unitOfWork } = database;

  // A base de origem do pavimento (ADR 0005): so a atualizacao a usa, entao a conexao nasce no
  // primeiro pedido.
  let source: PostgresDatabase | undefined;
  const sourceDatabase = (): PostgresDatabase => {
    if (source !== undefined) return source;
    if (environment.SOURCE_DATABASE_URL === undefined) {
      throw new DependencyUnavailableError('The pavement source database is not configured.');
    }
    source = new PostgresDatabase(
      { connectionString: environment.SOURCE_DATABASE_URL, poolMax: 2 },
      logger,
    );
    lifecycle.registerShutdown('postgres-source', () => source?.close());
    return source;
  };

  const readiness = new ReadinessService(
    [database.readinessProbe()],
    environment.READINESS_TIMEOUT_MS,
  );

  const relaySettings = {
    batchSize: environment.OUTBOX_BATCH_SIZE,
    leaseMs: environment.OUTBOX_LEASE_MS,
    retryDelayMs: environment.OUTBOX_RETRY_DELAY_MS,
    maxRetryDelayMs: environment.OUTBOX_MAX_RETRY_DELAY_MS,
  };
  const transport = new LocalEventTransport(dispatcher);
  // Sem outbox nao ha o que entregar: nenhum servico sobe o relay, e as tabelas nao sao lidas.
  const relay = environment.OUTBOX_ENABLED
    ? new OutboxRelay(outbox, transport, logger, relaySettings)
    : undefined;
  // Com o outbox ligado, o evento entra na mesma transacao do estado.
  const eventBus: EventBus = environment.OUTBOX_ENABLED
    ? new OutboxEventBus(outbox, unitOfWork)
    : new InMemoryEventBus(dispatcher, logger);
  if (!environment.OUTBOX_ENABLED) {
    logger.info('outbox.disabled', { delivery: 'in-memory', enableWith: 'OUTBOX_ENABLED=true' });
  }
  const authentication = new BasicAuthenticationVerifier(
    environment.BASIC_AUTH_USERNAME,
    environment.BASIC_AUTH_PASSWORD,
  );
  // O login do /docs e separado do das rotas (ADR 0037): a senha dele nao abre rota nenhuma.
  const docsAuthentication =
    environment.DOCS_USER !== undefined && environment.DOCS_PASSWORD_SHA256 !== undefined
      ? new DocsBasicAuthenticationVerifier(environment.DOCS_USER, environment.DOCS_PASSWORD_SHA256)
      : undefined;

  return {
    environment,
    logger,
    lifecycle,
    readiness,
    telemetry,
    clock,
    ids,
    dispatcher,
    unitOfWork,
    eventBus,
    idempotency,
    lock,
    shutdown: () => lifecycle.shutdown(),
    database,
    sourceDatabase,
    relay,
    authentication,
    docsAuthentication,
  } as const;
}

export type Container = ReturnType<typeof createContainer>;
