import type { Clock } from '../../core/contracts/clock.js';
import { DescribePavementPanelUseCase } from './application/describe-pavement-panel.usecase.js';
import { ListDivisionsUseCase } from './application/list-divisions.usecase.js';
import { SummarizeQualityUseCase } from './application/summarize-quality.usecase.js';
// intelicity:usecase-imports
import { pavementHttp } from './adapters/inbound/http/pavement.http.js';
// intelicity:channel-imports
import type { PavementQualityRepository } from './domain/ports/pavement-quality.repository.js';
// intelicity:port-imports

/**
 * O que o modulo precisa do mundo: as implementacoes das portas, escolhidas pelo composition root
 * (src/composition/modules.ts). O modulo nunca escolhe entre o adapter real e o de memoria.
 */
export interface PavementDependencies {
  readonly pavementQualityRepository: PavementQualityRepository;
  readonly clock: Clock;
  // intelicity:dependencies
}

function createUseCases(deps: PavementDependencies) {
  return {
    describePavementPanel: new DescribePavementPanelUseCase(
      deps.pavementQualityRepository,
      deps.clock,
    ),
    listDivisions: new ListDivisionsUseCase(deps.pavementQualityRepository),
    summarizeQuality: new SummarizeQualityUseCase(deps.pavementQualityRepository, deps.clock),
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
    // intelicity:channels
  };
}
