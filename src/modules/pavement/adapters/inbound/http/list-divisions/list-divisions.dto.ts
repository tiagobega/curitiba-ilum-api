import { z } from 'zod';
import type { ListDivisionsOutput } from '../../../../application/list-divisions.usecase.js';
import { DIVISION_SYSTEMS } from '../../../../domain/value-objects/quality-filter.vo.js';

export const listDivisionsQuery = z
  .object({
    system: z
      .enum(DIVISION_SYSTEMS)
      .default('administrative')
      .describe('Sistema de divisão: administrative (bairros etc., padrão) ou regional.'),
  })
  .strict();

export const listDivisionsResponse = z.object({
  system: z.enum(DIVISION_SYSTEMS).describe('Sistema das divisões listadas.'),
  data: z
    .array(
      z.object({
        name: z
          .string()
          .describe(
            'Nome da divisão: o valor dos filtros administrative_division e regional_division.',
          ),
        nickname: z.string().nullable().describe('Nome reduzido, quando a base tem.'),
        level: z.number().int().describe('Nível na hierarquia; quanto menor, mais abrangente.'),
        level_name: z
          .string()
          .nullable()
          .describe('Nome do nível como o cliente o chama (ex.: Bairro, Regional).'),
        parent_name: z
          .string()
          .nullable()
          .describe('Nome da divisão logo acima, para filtros em cascata; nulo no topo.'),
        id: z.number().int().describe('Identificador da divisão na base de origem.'),
        parent_id: z.number().int().nullable().describe('Identificador da divisão logo acima.'),
      }),
    )
    .describe('Do nível mais abrangente ao mais detalhado e, no nível, por nome.'),
});

export function toListDivisionsResponse(
  system: (typeof DIVISION_SYSTEMS)[number],
  output: ListDivisionsOutput,
): z.infer<typeof listDivisionsResponse> {
  const names = new Map(output.map((division) => [division.id, division.name]));
  return {
    system,
    data: output.map((division) => ({
      name: division.name,
      nickname: division.nickname,
      level: division.level,
      level_name: division.levelName,
      parent_name: division.parentId === null ? null : (names.get(division.parentId) ?? null),
      id: division.id,
      parent_id: division.parentId,
    })),
  };
}
