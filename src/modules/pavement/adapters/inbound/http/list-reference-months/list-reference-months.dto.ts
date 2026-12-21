import { z } from 'zod';
import type { ListReferenceMonthsOutput } from '../../../../application/list-reference-months.usecase.js';

export const listReferenceMonthsQuery = z.object({}).strict();

export const listReferenceMonthsResponse = z.object({
  default_month: z
    .string()
    .nullable()
    .describe('Mês em que o painel abre (RN-04), AAAA-MM; nulo sem dados.'),
  data: z
    .array(
      z.object({
        month: z.string().describe('Mês de referência, AAAA-MM: o valor do filtro month.'),
        first_day: z.iso.date().describe('Primeiro dia do mês, para eixos de tempo.'),
        is_default: z.boolean().describe('Se é o mês em que o painel abre (RN-04).'),
      }),
    )
    .describe('Meses com dados, do mais recente para o mais antigo.'),
});

export function toListReferenceMonthsResponse(
  output: ListReferenceMonthsOutput,
): z.infer<typeof listReferenceMonthsResponse> {
  return {
    default_month: output.defaultMonth?.toString() ?? null,
    data: output.months.map((month) => ({
      month: month.toString(),
      first_day: month.firstDay(),
      is_default: output.defaultMonth?.equals(month) ?? false,
    })),
  };
}
