import type { Clock } from '../../core/contracts/clock.js';
import type { Lock } from '../../core/contracts/lock.js';
import type { Logger } from '../../core/contracts/logger.js';
import type { UnitOfWork } from '../../core/contracts/unit-of-work.js';
import { ListDivisionExtentsUseCase } from './application/list-division-extents.usecase.js';
import { ListDivisionsUseCase } from './application/list-divisions.usecase.js';
import { ListReferenceMonthsUseCase } from './application/list-reference-months.usecase.js';
import { ListSegmentPiecesUseCase } from './application/list-segment-pieces.usecase.js';
import { SummarizeQualityUseCase } from './application/summarize-quality.usecase.js';
import { ListStreetsUseCase } from './application/list-streets.usecase.js';
import { ListDivisionChangesUseCase } from './application/list-division-changes.usecase.js';
import { ListBandChangesUseCase } from './application/list-band-changes.usecase.js';
import { ListAlertsUseCase } from './application/list-alerts.usecase.js';
import { RefreshSummaryUseCase } from './application/refresh-summary.usecase.js';
// intelicity:usecase-imports
import { pavementHttp } from './adapters/inbound/http/pavement.http.js';
import { pavementJobs } from './adapters/inbound/jobs/pavement.jobs.js';
// intelicity:channel-imports
import type { PavementQualityRepository } from './domain/ports/pavement-quality.repository.js';
import type { PavementSourceRepository } from './domain/ports/pavement-source.repository.js';
import type { PavementSummaryRepository } from './domain/ports/pavement-summary.repository.js';
// intelicity:port-imports

/**
 * O que o modulo precisa do mundo: as implementacoes das portas, escolhidas pelo composition root
 * (src/composition/modules.ts). O modulo nunca escolhe entre o adapter real e o de memoria.
 */
export interface PavementDependencies {
  readonly pavementQualityRepository: PavementQualityRepository;
  readonly pavementSourceRepository: PavementSourceRepository;
  readonly pavementSummaryRepository: PavementSummaryRepository;
  readonly unitOfWork: UnitOfWork;
  readonly lock: Lock;
  readonly logger: Logger;
  readonly clock: Clock;
  /** Teto de linhas de uma resposta sem paginacao: segmentos, extensoes e ruas (ADRs 0002 a 0004). */
  readonly maxSegmentPieces: number;
  // intelicity:dependencies
}

function createUseCases(deps: PavementDependencies) {
  return {
    listReferenceMonths: new ListReferenceMonthsUseCase(deps.pavementQualityRepository, deps.clock),
    listDivisions: new ListDivisionsUseCase(deps.pavementQualityRepository),
    summarizeQuality: new SummarizeQualityUseCase(deps.pavementQualityRepository, deps.clock),
    listSegmentPieces: new ListSegmentPiecesUseCase(
      deps.pavementQualityRepository,
      deps.clock,
      deps.maxSegmentPieces,
    ),
    listDivisionExtents: new ListDivisionExtentsUseCase(
      deps.pavementQualityRepository,
      deps.clock,
      deps.maxSegmentPieces,
    ),
    listStreets: new ListStreetsUseCase(
      deps.pavementQualityRepository,
      deps.clock,
      deps.maxSegmentPieces,
    ),
    listDivisionChanges: new ListDivisionChangesUseCase(deps.pavementQualityRepository, deps.clock),
    listBandChanges: new ListBandChangesUseCase(
      deps.pavementQualityRepository,
      deps.clock,
      deps.maxSegmentPieces,
    ),
    listAlerts: new ListAlertsUseCase(
      deps.pavementQualityRepository,
      deps.clock,
      deps.maxSegmentPieces,
    ),
    refreshSummary: new RefreshSummaryUseCase(
      deps.pavementSourceRepository,
      deps.pavementSummaryRepository,
      deps.unitOfWork,
      deps.lock,
    ),
    // intelicity:usecases
  };
}

/** Os casos de uso do modulo, montados uma vez e usados por todas as entradas. */
export type PavementUseCases = ReturnType<typeof createUseCases>;

/**
 * A montagem do modulo (ADR 0016): cria os casos de uso uma vez e entrega, por canal, as entradas
 * que o modulo oferece. Nao recebe framework nenhum; quem pluga as entradas e cada servico.
 */
export function createPavement(deps: PavementDependencies) {
  const usecases = createUseCases(deps);
  return {
    name: 'pavement',
    usecases,
    http: pavementHttp(usecases),
    jobs: pavementJobs(usecases, deps.logger),
    // intelicity:channels
  };
}
