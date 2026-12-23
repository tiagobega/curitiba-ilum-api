import { z } from 'zod';
import type { ListBandChangesOutput } from '../../../../application/list-band-changes.usecase.js';
import { CHANGE_DIRECTIONS } from '../../../../domain/value-objects/band-change.vo.js';
import {
  QUALITY_BAND_COLORS,
  QUALITY_BAND_LABELS,
  QUALITY_BANDS,
} from '../../../../domain/value-objects/quality-band.vo.js';
import { BAND_LABELS } from '../common/quality-band.dto.js';
import {
  comparedMonths,
  qualityFilterQuery,
  roundMeters,
  roundPct,
  toQualityFilterInput,
} from '../common/quality-filter.dto.js';

export const listBandChangesQuery = z.object(qualityFilterQuery).strict();
export const toListBandChangesInput = toQualityFilterInput;

const total = (text: string) =>
  z.number().int().nullable().describe(`${text}, em metros; nulo sem mês anterior.`);
const share = (text: string) =>
  z.number().nullable().describe(`${text}, em % da extensão com faixa nos dois meses.`);

export const listBandChangesResponse = z.object({
  ...comparedMonths,
  comparable_meters: total('Extensão com faixa nos dois meses'),
  worsened_meters: total('Extensão que piorou duas faixas ou mais'),
  worsened_share_pct: share('Extensão que piorou duas faixas ou mais'),
  improved_meters: total('Extensão que melhorou duas faixas ou mais'),
  improved_share_pct: share('Extensão que melhorou duas faixas ou mais'),
  data: z
    .array(
      z.object({
        direction: z
          .enum(CHANGE_DIRECTIONS)
          .describe('Sentido da mudança: worsened (piorou) ou improved (melhorou).'),
        street: z.string().nullable().describe('Logradouro; nulo para segmentos sem nome.'),
        from_band: z.enum(QUALITY_BANDS).describe('Faixa no mês anterior.'),
        from_label: z.enum(BAND_LABELS).describe('Nome da faixa no mês anterior.'),
        from_color: z.string().describe('Cor da faixa no mês anterior, em hexadecimal.'),
        to_band: z.enum(QUALITY_BANDS).describe('Faixa no mês de referência.'),
        to_label: z.enum(BAND_LABELS).describe('Nome da faixa no mês de referência.'),
        to_color: z.string().describe('Cor da faixa no mês de referência, em hexadecimal.'),
        extension_meters: z
          .number()
          .int()
          .describe('Extensão do logradouro que fez esta transição, em metros.'),
      }),
    )
    .describe(
      'Uma linha por logradouro e transição: primeiro o que piorou, da maior extensão para a menor.',
    ),
});

export function toListBandChangesResponse(
  output: ListBandChangesOutput,
): z.infer<typeof listBandChangesResponse> {
  return {
    month: output.month.toString(),
    previous_month: output.previousMonth?.toString() ?? null,
    comparable_meters: roundMeters(output.comparableMeters),
    worsened_meters: roundMeters(output.worsenedMeters),
    worsened_share_pct: roundPct(output.worsenedPct),
    improved_meters: roundMeters(output.improvedMeters),
    improved_share_pct: roundPct(output.improvedPct),
    data: output.changes.map((change) => ({
      direction: change.direction,
      street: change.street,
      from_band: change.from,
      from_label: QUALITY_BAND_LABELS[change.from],
      from_color: QUALITY_BAND_COLORS[change.from],
      to_band: change.to,
      to_label: QUALITY_BAND_LABELS[change.to],
      to_color: QUALITY_BAND_COLORS[change.to],
      extension_meters: roundMeters(change.meters),
    })),
  };
}
