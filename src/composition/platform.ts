import { defineJob, type JobDefinition } from '../apps/job/job-definition.js';

import type { Container } from './container.js';

/**
 * As entradas da plataforma: as que todo backend com persistencia tem, e que nao sao de modulo
 * nenhum (ADR 0020). O nome comeca por `platform.`, que nao pode ser nome de modulo.
 */

export function platformJobs(core: Container): readonly JobDefinition[] {
  const { environment, logger, relay } = core;
  if (relay === undefined) return [];
  return [
    defineJob({
      name: 'platform.outbox-purge',
      schedule: '0 4 * * *',
      async run() {
        const removed = await relay.purge(environment.OUTBOX_RETENTION_DAYS);
        logger.info('outbox.purged', { removed });
      },
    }),
  ];
}
