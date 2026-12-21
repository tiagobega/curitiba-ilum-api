import { AUTHENTICATED } from '../../../../../../apps/api/authorization.js';
import { defineRoute } from '../../../../../../apps/api/http-route.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import {
  describePavementPanelQuery,
  describePavementPanelResponse,
  toDescribePavementPanelResponse,
} from './describe-pavement-panel.dto.js';

/** Valida, traduz, chama um caso de uso e traduz de volta. Nao decide nada de negocio. */
export function describePavementPanelController(
  usecases: Pick<PavementUseCases, 'describePavementPanel'>,
) {
  return defineRoute({
    name: 'pavement.describe-pavement-panel',
    method: 'GET',
    path: '/v1/pavement/meta',
    authorization: AUTHENTICATED,
    summary: 'Descreve o painel de pavimento da cidade.',
    description:
      'Meses com dados, mês padrão (RN-04), faixas de qualidade, sistemas e níveis de divisão e ' +
      'quais bases existem para a cidade. O painel chama uma vez, antes de montar a tela.',
    tags: ['pavement'],
    schema: {
      query: describePavementPanelQuery,
      response: { 200: describePavementPanelResponse },
    },
    async handle() {
      const output = await usecases.describePavementPanel.execute();
      return { status: 200, body: toDescribePavementPanelResponse(output) };
    },
  });
}
