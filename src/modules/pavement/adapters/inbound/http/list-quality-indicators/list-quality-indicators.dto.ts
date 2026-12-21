import { z } from 'zod';
import type { SummarizeQualityOutput } from '../../../../application/summarize-quality.usecase.js';
import {
  ASSESSMENTS,
  QUALITY_INDICATOR_LABELS,
  QUALITY_INDICATORS,
  qualityIndicators,
} from '../../../../domain/value-objects/quality-indicator.vo.js';
import {
  comparedMonths,
  qualityFilterQuery,
  roundMeters,
  roundPct,
} from '../common/quality-filter.dto.js';

export const listQualityIndicatorsQuery = z.object(qualityFilterQuery).strict();

const LABELS = QUALITY_INDICATORS.map((key) => QUALITY_INDICATOR_LABELS[key]) as [
  string,
  ...string[],
];

export const listQualityIndicatorsResponse = z.object({
  ...comparedMonths,
  data: z
    .array(
      z.object({
        indicator: z.enum(QUALITY_INDICATORS).describe('Qual indicador a linha traz.'),
        label: z.enum(LABELS).describe('Nome do indicador como o cartão mostra.'),
        value: z
          .number()
          .nullable()
          .describe(
            'Valor do cartão: metros em evaluated_meters, % da extensão avaliada (1 casa) nos demais; nulo sem extensão avaliada.',
          ),
        unit: z.enum(['m', '%']).describe('Unidade de value.'),
        meters: z.number().int().describe('Extensão em metros por trás do valor.'),
        change: z
          .number()
          .nullable()
          .describe('Variação contra o mês anterior, 1 casa (RN-07); nula sem mês anterior.'),
        change_unit: z
          .enum(['%', 'p.p.'])
          .describe('Unidade de change: % para metros, p.p. para percentuais.'),
        assessment: z
          .enum(ASSESSMENTS)
          .nullable()
          .describe(
            'Leitura da variação: improved, worsened, unchanged ou neutral (sem melhor nem pior); nula sem mês anterior.',
          ),
      }),
    )
    .describe(
      'Os cartões de resumo, na ordem do painel: metros avaliados, Ótimo + Bom, Regular e Ruim + Péssimo (RF-VG-02 a 04).',
    ),
});

export function toListQualityIndicatorsResponse(
  output: SummarizeQualityOutput,
): z.infer<typeof listQualityIndicatorsResponse> {
  return {
    month: output.month.toString(),
    previous_month: output.previousMonth?.toString() ?? null,
    data: qualityIndicators(output).map((row) => ({
      indicator: row.indicator,
      label: QUALITY_INDICATOR_LABELS[row.indicator],
      value:
        row.value === null ? null : row.unit === 'm' ? roundMeters(row.value) : roundPct(row.value),
      unit: row.unit,
      meters: roundMeters(row.meters),
      change: roundPct(row.change),
      change_unit: row.changeUnit,
      assessment: row.assessment,
    })),
  };
}
