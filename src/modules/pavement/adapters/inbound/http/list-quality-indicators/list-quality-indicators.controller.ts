import { AUTHENTICATED } from '../../../../../../apps/api/authorization.js';
import { defineRoute } from '../../../../../../apps/api/http-route.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import { toQualityFilterInput } from '../common/quality-filter.dto.js';
import {
  listQualityIndicatorsQuery,
  listQualityIndicatorsResponse,
  toListQualityIndicatorsResponse,
} from './list-quality-indicators.dto.js';

/** Valida, traduz, chama um caso de uso e traduz de volta. Nao decide nada de negocio. */
export function listQualityIndicatorsController(
  usecases: Pick<PavementUseCases, 'summarizeQuality'>,
) {
  return defineRoute({
    name: 'pavement.list-quality-indicators',
    method: 'GET',
    path: '/v1/pavement/indicators',
    authorization: AUTHENTICATED,
    summary: 'Lista os indicadores de resumo da qualidade no recorte.',
    description:
      'Uma linha por cartão de resumo (RF-VG-02 a 04): metros avaliados, Ótimo + Bom, Regular e ' +
      'Ruim + Péssimo, com valor, variação contra o mês anterior (RN-07) e se ela é melhora ou ' +
      'piora. Para um cartão, filtre a linha pelo campo indicator.',
    errors: {
      404: 'O mês pedido não tem dados, ou a cidade ainda não tem nenhum.',
      422: 'Divisão que a cidade não tem, ou extensão mínima maior que a máxima.',
    },
    tags: ['pavement'],
    schema: {
      query: listQualityIndicatorsQuery,
      response: { 200: listQualityIndicatorsResponse },
    },
    async handle(request) {
      const output = await usecases.summarizeQuality.execute(toQualityFilterInput(request.query));
      return { status: 200, body: toListQualityIndicatorsResponse(output) };
    },
  });
}
