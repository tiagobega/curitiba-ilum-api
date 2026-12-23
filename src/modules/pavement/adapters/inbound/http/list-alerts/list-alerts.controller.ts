import { AUTHENTICATED } from '../../../../../../apps/api/authorization.js';
import { defineRoute } from '../../../../../../apps/api/http-route.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import {
  listAlertsQuery,
  listAlertsResponse,
  toListAlertsInput,
  toListAlertsResponse,
} from './list-alerts.dto.js';

/** Valida, traduz, chama um caso de uso e traduz de volta. Nao decide nada de negocio. */
export function listAlertsController(usecases: Pick<PavementUseCases, 'listAlerts'>) {
  return defineRoute({
    name: 'pavement.list-alerts',
    method: 'GET',
    path: '/v1/pavement/alerts',
    authorization: AUTHENTICATED,
    summary: 'Lista os alertas do mês que dependem só da faixa de qualidade.',
    description:
      'Uma linha por alerta do mês (RN-23, RF-AL-01), na ordem dos tipos do requisito e, em cada tipo, ' +
      'do maior valor para o menor. Traz dois dos seis alertas: piora brusca e região em piora contínua. ' +
      'Os outros quatro dependem de detecções, recapeamentos ou tempo percorrido, que esta API não lê. ' +
      'division_system e division_level valem só para o alerta de região.',
    errors: {
      404: 'O mês pedido não tem dados, ou a cidade ainda não tem nenhum.',
      422: 'Divisão que a cidade não tem, extensão mínima maior que a máxima, nível que o sistema não tem, ou recorte acima do teto de linhas.',
    },
    tags: ['pavement'],
    schema: { query: listAlertsQuery, response: { 200: listAlertsResponse } },
    async handle(request) {
      const output = await usecases.listAlerts.execute(toListAlertsInput(request.query));
      return { status: 200, body: toListAlertsResponse(output) };
    },
  });
}
