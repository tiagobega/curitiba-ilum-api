import { AUTHENTICATED } from '../../../../../../apps/api/authorization.js';
import { defineRoute } from '../../../../../../apps/api/http-route.js';
import type { PavementUseCases } from '../../../../pavement.module.js';
import {
  listDivisionChangesQuery,
  listDivisionChangesResponse,
  toListDivisionChangesInput,
  toListDivisionChangesResponse,
} from './list-division-changes.dto.js';

/** Valida, traduz, chama um caso de uso e traduz de volta. Nao decide nada de negocio. */
export function listDivisionChangesController(
  usecases: Pick<PavementUseCases, 'listDivisionChanges'>,
) {
  return defineRoute({
    name: 'pavement.list-division-changes',
    method: 'GET',
    path: '/v1/pavement/division-changes',
    authorization: AUTHENTICATED,
    summary: 'Lista a variação de Ruim + Péssimo de cada divisão contra o mês anterior.',
    description:
      'Uma linha por divisão do sistema e nível pedidos, com o % da extensão em Ruim + Péssimo no mês, ' +
      'no mês anterior e a variação em p.p. (RF-VG-09), da maior melhora para a maior piora. Sem level, ' +
      'usa o nível mais alto com mais de uma divisão. Não é paginada: é limitada pelas divisões da cidade.',
    errors: {
      404: 'O mês pedido não tem dados, ou a cidade ainda não tem nenhum.',
      422: 'Divisão que a cidade não tem, extensão mínima maior que a máxima, ou nível que o sistema não tem.',
    },
    tags: ['pavement'],
    schema: { query: listDivisionChangesQuery, response: { 200: listDivisionChangesResponse } },
    async handle(request) {
      const output = await usecases.listDivisionChanges.execute(
        toListDivisionChangesInput(request.query),
      );
      return { status: 200, body: toListDivisionChangesResponse(output) };
    },
  });
}
