import { z } from 'zod';
import type { SummarizeQualityOutput } from '../../../../application/summarize-quality.usecase.js';
import {
  QUALITY_BAND_LABELS,
  QUALITY_BANDS,
} from '../../../../domain/value-objects/quality-band.vo.js';
import {
  comparedMonths,
  qualityFilterQuery,
  roundMeters,
  roundPct,
} from '../common/quality-filter.dto.js';

export const listBandSharesQuery = z.object(qualityFilterQuery).strict();

/** Cores das faixas no painel V2, da melhor para a pior. */
const BAND_COLORS = {
  excellent: '#3a7d4c',
  good: '#8fcf8a',
  fair: '#ecd25e',
  poor: '#e5917f',
  very_poor: '#a3302e',
} as const;

const LABELS = QUALITY_BANDS.map((band) => QUALITY_BAND_LABELS[band]) as [string, ...string[]];

export const listBandSharesResponse = z.object({
  ...comparedMonths,
  data: z
    .array(
      z.object({
        band: z.enum(QUALITY_BANDS).describe('Faixa de qualidade (RN-01).'),
        label: z.enum(LABELS).describe('Nome da faixa: Ótimo, Bom, Regular, Ruim ou Péssimo.'),
        rank: z
          .number()
          .int()
          .min(1)
          .max(5)
          .describe('Ordem da faixa, de 1 (Ótimo) a 5 (Péssimo), para ordenar legendas e barras.'),
        color: z.string().describe('Cor da faixa no painel V2, em hexadecimal.'),
        meters: z.number().int().describe('Extensão avaliada na faixa, em metros.'),
        share_pct: z
          .number()
          .nullable()
          .describe(
            '% da extensão avaliada do recorte (RN-06), 1 casa; nulo sem extensão avaliada.',
          ),
        share_pct_change_pp: z
          .number()
          .nullable()
          .describe('Variação do % contra o mês anterior, em p.p. (RN-07); nula sem mês anterior.'),
      }),
    )
    .describe('As cinco faixas, da melhor para a pior; somam a extensão avaliada (RF-VG-05).'),
});

export function toListBandSharesResponse(
  output: SummarizeQualityOutput,
): z.infer<typeof listBandSharesResponse> {
  return {
    month: output.month.toString(),
    previous_month: output.previousMonth?.toString() ?? null,
    data: QUALITY_BANDS.map((band, index) => ({
      band,
      label: QUALITY_BAND_LABELS[band],
      rank: index + 1,
      color: BAND_COLORS[band],
      meters: roundMeters(output.bands[band].meters),
      share_pct: roundPct(output.bands[band].sharePct),
      share_pct_change_pp: roundPct(output.bands[band].sharePctChangePp),
    })),
  };
}
