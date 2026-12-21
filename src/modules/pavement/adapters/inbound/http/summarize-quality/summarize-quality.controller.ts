import { AUTHENTICATED } from '../../../../../../apps/api/authorization.js';
import { defineRoute } from '../../../../../../apps/api/http-route.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import { toQualityFilterInput } from '../common/quality-filter.dto.js';
import {
  summarizeQualityQuery,
  summarizeQualityResponse,
  toSummarizeQualityResponse,
} from './summarize-quality.dto.js';

/** Valida, traduz, chama um caso de uso e traduz de volta. Nao decide nada de negocio. */
export function summarizeQualityController(usecases: Pick<PavementUseCases, 'summarizeQuality'>) {
  return defineRoute({
    name: 'pavement.summarize-quality',
    method: 'GET',
    path: '/v1/pavement/summary',
    authorization: AUTHENTICATED,
    summary: 'Resume a qualidade do pavimento no recorte.',
    description:
      'Extensão avaliada e extensão e % de cada faixa e de Ótimo + Bom, Regular e Ruim + Péssimo, ' +
      'com a variação contra o mês imediatamente anterior (RF-VG-02 a 05, RN-06, RN-07). Percentuais ' +
      'com 1 casa e metros inteiros (RN-12). Variações nulas quando o mês anterior não tem dados.',
    errors: { 404: 'O mês pedido não tem dados, ou a cidade ainda não tem nenhum.' },
    tags: ['pavement'],
    schema: { query: summarizeQualityQuery, response: { 200: summarizeQualityResponse } },
    async handle(request) {
      const output = await usecases.summarizeQuality.execute(toQualityFilterInput(request.query));
      return { status: 200, body: toSummarizeQualityResponse(output) };
    },
  });
}
