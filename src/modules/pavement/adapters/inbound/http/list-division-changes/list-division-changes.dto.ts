import { z } from 'zod';
import type {
  ListDivisionChangesInput,
  ListDivisionChangesOutput,
} from '../../../../application/list-division-changes.usecase.js';
import { DIVISION_SYSTEMS } from '../../../../domain/value-objects/quality-filter.vo.js';
import { ASSESSMENTS } from '../../../../domain/value-objects/quality-indicator.vo.js';
import {
  comparedMonths,
  qualityFilterQuery,
  roundMeters,
  roundPct,
  toQualityFilterInput,
} from '../common/quality-filter.dto.js';

export const listDivisionChangesQuery = z
  .object({
    ...qualityFilterQuery,
    system: z
      .enum(DIVISION_SYSTEMS)
      .describe('Sistema de divisão: administrative (ex.: bairros) ou regional.'),
    level: z.coerce
      .number()
      .int()
      .min(0)
      .max(100)
      .optional()
      .describe(
        'Nível da hierarquia (campo level de GET /v1/pavement/divisions). Ausente, o mais alto com mais de uma divisão.',
      ),
  })
  .strict();

export function toListDivisionChangesInput(
  query: z.output<typeof listDivisionChangesQuery>,
): ListDivisionChangesInput {
  return {
    ...toQualityFilterInput(query),
    system: query.system,
    ...(query.level === undefined ? {} : { level: query.level }),
  };
}

export const listDivisionChangesResponse = z.object({
  ...comparedMonths,
  data: z
    .array(
      z.object({
        division: z.string().describe('Nome da divisão: o valor dos filtros de divisão.'),
        level: z.number().int().describe('Nível na hierarquia; quanto menor, mais abrangente.'),
        level_name: z.string().nullable().describe('Nome do nível (ex.: Bairro, Regional).'),
        parent_division: z.string().nullable().describe('Divisão acima, no mesmo sistema.'),
        extension_meters: z
          .number()
          .int()
          .describe('Extensão avaliada da divisão no mês, em metros.'),
        extension_critical_meters: z
          .number()
          .int()
          .describe('Extensão em Ruim + Péssimo no mês, em metros.'),
        critical_share_pct: z
          .number()
          .nullable()
          .describe('% da extensão avaliada em Ruim + Péssimo; nulo sem extensão no mês.'),
        previous_critical_share_pct: z
          .number()
          .nullable()
          .describe('O mesmo % no mês anterior; nulo sem dados.'),
        change_pp: z
          .number()
          .nullable()
          .describe('Variação em p.p. contra o mês anterior (RN-07); negativa é melhora.'),
        assessment: z
          .enum(ASSESSMENTS)
          .nullable()
          .describe('Leitura da variação: improved, worsened ou unchanged; nula sem comparação.'),
      }),
    )
    .describe('Uma linha por divisão, da maior melhora para a maior piora.'),
});

export function toListDivisionChangesResponse(
  output: ListDivisionChangesOutput,
): z.infer<typeof listDivisionChangesResponse> {
  return {
    month: output.month.toString(),
    previous_month: output.previousMonth?.toString() ?? null,
    data: output.changes.map((change) => ({
      division: change.division.name,
      level: change.division.level,
      level_name: change.division.levelName,
      parent_division: change.parentName,
      extension_meters: roundMeters(change.evaluatedMeters),
      extension_critical_meters: roundMeters(change.criticalMeters),
      critical_share_pct: roundPct(change.criticalPct),
      previous_critical_share_pct: roundPct(change.previousCriticalPct),
      change_pp: roundPct(change.changePp),
      assessment: change.assessment,
    })),
  };
}
