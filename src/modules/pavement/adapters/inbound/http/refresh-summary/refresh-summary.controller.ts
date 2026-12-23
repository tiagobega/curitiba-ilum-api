import { AUTHENTICATED } from '../../../../../../apps/api/authorization.js';
import { defineRoute } from '../../../../../../apps/api/http-route.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import { refreshSummaryResponse, toRefreshSummaryResponse } from './refresh-summary.dto.js';

/** Valida, traduz, chama um caso de uso e traduz de volta. Nao decide nada de negocio. */
export function refreshSummaryController(usecases: Pick<PavementUseCases, 'refreshSummary'>) {
  return defineRoute({
    name: 'pavement.refresh-summary',
    method: 'POST',
    path: '/v1/pavement/refresh',
    authorization: AUTHENTICATED,
    summary: 'Atualiza os dados do painel a partir da base de origem.',
    description:
      'Traz da base de origem só os meses novos ou corrigidos e responde quando termina (ADR 0006). ' +
      'Não recebe corpo. Pode ser repetida: sem novidade na origem, nada é gravado. Se a conexão cair ' +
      'antes da resposta, a atualização continua no servidor.',
    errors: {
      409: 'Já existe uma atualização em andamento, ou a origem mudou durante a leitura de um mês.',
      503: 'A base de origem não respondeu. O painel continua com os dados da última atualização.',
    },
    tags: ['pavement'],
    schema: { response: { 200: refreshSummaryResponse } },
    async handle() {
      return {
        status: 200,
        body: toRefreshSummaryResponse(await usecases.refreshSummary.execute()),
      };
    },
  });
}
