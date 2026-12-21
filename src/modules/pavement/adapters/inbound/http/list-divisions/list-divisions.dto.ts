import { z } from 'zod';
import type { ListDivisionsOutput } from '../../../../application/list-divisions.usecase.js';
import { DIVISION_SYSTEMS } from '../../../../domain/value-objects/quality-filter.vo.js';

export const listDivisionsQuery = z
  .object({
    system: z
      .enum(DIVISION_SYSTEMS)
      .default('administrative')
      .describe('Sistema de divisão: administrative (padrão) ou regional.'),
  })
  .strict();

export const listDivisionsResponse = z.object({
  system: z.enum(DIVISION_SYSTEMS),
  items: z
    .array(
      z.object({
        id: z.number().int(),
        name: z.string(),
        nickname: z.string().nullable(),
        level: z.number().int(),
        level_name: z.string().nullable(),
        parent_id: z.number().int().nullable(),
      }),
    )
    .describe('Do nível mais abrangente ao mais detalhado e, no nível, por nome.'),
});

export function toListDivisionsResponse(
  system: (typeof DIVISION_SYSTEMS)[number],
  output: ListDivisionsOutput,
): z.infer<typeof listDivisionsResponse> {
  return {
    system,
    items: output.map((division) => ({
      id: division.id,
      name: division.name,
      nickname: division.nickname,
      level: division.level,
      level_name: division.levelName,
      parent_id: division.parentId,
    })),
  };
}
