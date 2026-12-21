import { z } from 'zod';
import type { SummarizeQualityOutput } from '../../../../application/summarize-quality.usecase.js';
import { QUALITY_BANDS } from '../../../../domain/value-objects/quality-band.vo.js';
import { qualityFilterQuery, roundMeters, roundPct } from '../common/quality-filter.dto.js';

export const summarizeQualityQuery = z.object(qualityFilterQuery).strict();

const groupShare = z.object({
  meters: z.number().int(),
  share_pct: z.number().nullable(),
  share_pct_change_pp: z.number().nullable(),
});

export const summarizeQualityResponse = z.object({
  month: z.string().describe('Mês de referência, AAAA-MM.'),
  previous_month: z.string().nullable().describe('Mês comparado; nulo quando ele não tem dados.'),
  evaluated: z.object({
    meters: z.number().int().describe('Extensão avaliada do recorte (RF-VG-02).'),
    change_pct: z.number().nullable().describe('Variação contra o mês anterior, em %.'),
  }),
  bands: z
    .array(
      z.object({
        band: z.enum(QUALITY_BANDS),
        meters: z.number().int(),
        share_pct: z.number().nullable(),
      }),
    )
    .describe('As cinco faixas, da melhor para a pior (RF-VG-05).'),
  groups: z
    .object({ positive: groupShare, fair: groupShare, critical: groupShare })
    .describe('Ótimo + Bom, Regular e Ruim + Péssimo (RF-VG-03 e 04); variação em p.p.'),
});

export function toSummarizeQualityResponse(
  output: SummarizeQualityOutput,
): z.infer<typeof summarizeQualityResponse> {
  const group = (value: SummarizeQualityOutput['groups']['positive']) => ({
    meters: roundMeters(value.meters),
    share_pct: roundPct(value.sharePct),
    share_pct_change_pp: roundPct(value.sharePctChangePp),
  });
  return {
    month: output.month.toString(),
    previous_month: output.previousMonth?.toString() ?? null,
    evaluated: {
      meters: roundMeters(output.evaluatedMeters),
      change_pct: roundPct(output.evaluatedMetersChangePct),
    },
    bands: QUALITY_BANDS.map((band) => ({
      band,
      meters: roundMeters(output.bands[band].meters),
      share_pct: roundPct(output.bands[band].sharePct),
    })),
    groups: {
      positive: group(output.groups.positive),
      fair: group(output.groups.fair),
      critical: group(output.groups.critical),
    },
  };
}
