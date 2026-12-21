import { buildHttpApplication } from '../apps/api/app.js';
import { registerHttpRoutes } from '../apps/api/register-routes.js';
import { startRelayLoop } from '../infrastructure/events/outbox-relay.js';
import { createContainer } from './container.js';
import { collectEntries } from './entries.js';
import { createModules } from './modules.js';
import { handleShutdownSignals } from './process-signals.js';

const container = createContainer();
const modules = createModules(container);
const application = await buildHttpApplication(container);
// As rotas dos modulos entram depois da borda e antes do listen (ADR 0019, docs/padroes/02).
registerHttpRoutes(
  application,
  collectEntries(
    modules.map((module) => module.http),
    'HTTP route',
  ),
);
// No SQS a API entrega o outbox; sem worker, tambem faz a entrega local.
if (container.relay !== undefined) {
  const relayLoop = startRelayLoop(
    container.relay,
    container.environment.OUTBOX_POLL_MS,
    container.logger,
  );
  container.lifecycle.registerShutdown('outbox-relay', () => relayLoop.stop());

  container.logger.info('outbox.relay_in_api', { reason: 'api owns outbox delivery' });
}

// `application.close()` dispara o onClose, que fecha os recursos do container.
handleShutdownSignals('api', container.logger, container.environment.SHUTDOWN_TIMEOUT_MS, () =>
  application.close(),
);
await application.listen({ host: container.environment.HOST, port: container.environment.PORT });
container.logger.info('application.started', {
  service: 'api',
  modules: modules.map((module) => module.name),
  version: container.environment.SERVICE_VERSION,
  commit: container.environment.COMMIT_SHA,
  stage: container.environment.STAGE,
  runtime: process.version,
});
