import type { Container } from './container.js';
import type { ModuleDefinition } from './module-definition.js';
import { PavementQualityRepositoryPostgres } from '../modules/pavement/adapters/outbound/postgres/pavement-quality.repository.postgres.js';
import { PavementSourceRepositoryPostgres } from '../modules/pavement/adapters/outbound/postgres/pavement-source.repository.postgres.js';
import { PavementSummaryRepositoryPostgres } from '../modules/pavement/adapters/outbound/postgres/pavement-summary.repository.postgres.js';
import { createPavement } from '../modules/pavement/pavement.module.js';
// intelicity:module-imports
// ^ `intelicity backend add module` insere os imports dos módulos logo acima deste marcador.
//   Não remova os marcadores `intelicity:`: sem eles o comando não sabe onde escrever.

/**
 * Os módulos de negócio do backend.
 *
 * Este arquivo é do time — módulo é conteúdo do projeto, não do template (ADR 0012). Aqui o
 * composition root escolhe a implementação de cada porta e liga os módulos entre si: o adapter que
 * implementa a porta de um módulo chamando a API pública de outro recebe aqui o caso de uso dele
 * (ADR 0018). Cada módulo é montado uma vez, e todos os serviços usam a mesma montagem.
 */
export function createModules(core: Container): readonly ModuleDefinition[] {
  core.logger.debug('modules.creating');
  const pavement = createPavement({
    // A API le o resumo na base propria; so a atualizacao le a origem, que e somente leitura (ADRs 0005 e 0006).
    pavementQualityRepository: new PavementQualityRepositoryPostgres(
      core.database,
      core.environment.PAVEMENT_IBGE_CODE,
    ),
    pavementSourceRepository: new PavementSourceRepositoryPostgres(
      core.sourceDatabase,
      core.environment.PAVEMENT_IBGE_CODE,
    ),
    pavementSummaryRepository: new PavementSummaryRepositoryPostgres(
      core.database,
      core.environment.PAVEMENT_IBGE_CODE,
    ),
    unitOfWork: core.unitOfWork,
    lock: core.lock,
    logger: core.logger,
    clock: core.clock,
    maxSegmentPieces: core.environment.PAVEMENT_SEGMENTS_MAX_ROWS,
    // intelicity:pavement-dependencies
  });
  // intelicity:module-registrations
  return [
    pavement,
    // intelicity:module-list
  ];
}
