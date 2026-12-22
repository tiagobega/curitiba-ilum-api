import { z } from 'zod';
import type { ListDivisionExtentsOutput } from '../../../../application/list-division-extents.usecase.js';
import {
  QUALITY_BAND_COLORS,
  QUALITY_BAND_LABELS,
  QUALITY_BANDS,
  QUALITY_GROUP_LABELS,
  QUALITY_GROUPS,
  qualityGroupOf,
  type QualityGroup,
} from '../../../../domain/value-objects/quality-band.vo.js';
import { qualityFilterQuery, roundMeters } from '../common/quality-filter.dto.js';

export const listDivisionExtentsQuery = z.object(qualityFilterQuery).strict();

const LABELS = QUALITY_BANDS.map((band) => QUALITY_BAND_LABELS[band]) as [string, ...string[]];
const GROUP_LABELS = (Object.keys(QUALITY_GROUPS) as QualityGroup[]).map(
  (group) => QUALITY_GROUP_LABELS[group],
) as [string, ...string[]];

/** So `data` no topo: o InteliLens achata topo e linhas nas mesmas colunas. */
export const listDivisionExtentsResponse = z.object({
  data: z
    .array(
      z.object({
        month: z.string().describe('Mês de referência, AAAA-MM: o valor do filtro de mês.'),
        month_start: z.iso.date().describe('Primeiro dia do mês, para o eixo de tempo.'),
        administrative_division: z
          .string()
          .nullable()
          .describe('Divisão administrativa (ex.: bairro).'),
        regional_division: z.string().nullable().describe('Divisão regional (ex.: regional).'),
        band: z.enum(QUALITY_BANDS).describe('Faixa de qualidade (RN-01).'),
        label: z.enum(LABELS).describe('Nome da faixa: Ótimo, Bom, Regular, Ruim ou Péssimo.'),
        rank: z
          .number()
          .int()
          .min(1)
          .max(5)
          .describe('Ordem da faixa, de 1 (Ótimo) a 5 (Péssimo).'),
        color: z.string().describe('Cor da faixa no painel V2, em hexadecimal.'),
        quality_group: z
          .enum(GROUP_LABELS)
          .describe('Agrupamento da faixa (RN-03): Ótimo + Bom, Regular ou Ruim + Péssimo.'),
        // `extension_` de proposito: o cartao do InteliLens so soma colunas com nome de quantidade.
        extension_meters: z
          .number()
          .int()
          .describe(
            'Extensão da faixa neste mês e par de divisões, em metros; somar não conta nada duas vezes.',
          ),
      }),
    )
    .describe(
      'Uma linha por mês, par de divisões e faixa: o painel soma e filtra no navegador (cartões, distribuição, evolução e regiões).',
    ),
});

export function toListDivisionExtentsResponse(
  output: ListDivisionExtentsOutput,
): z.infer<typeof listDivisionExtentsResponse> {
  return {
    data: output.map((extent) => ({
      month: extent.month.toString(),
      month_start: extent.month.firstDay(),
      administrative_division: extent.administrativeDivision,
      regional_division: extent.regionalDivision,
      band: extent.band,
      label: QUALITY_BAND_LABELS[extent.band],
      rank: QUALITY_BANDS.indexOf(extent.band) + 1,
      color: QUALITY_BAND_COLORS[extent.band],
      quality_group: QUALITY_GROUP_LABELS[qualityGroupOf(extent.band)],
      extension_meters: roundMeters(extent.meters),
    })),
  };
}
