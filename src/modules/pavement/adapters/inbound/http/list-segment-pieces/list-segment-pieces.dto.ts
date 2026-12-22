import { z } from 'zod';
import type { ListSegmentPiecesOutput } from '../../../../application/list-segment-pieces.usecase.js';
import { isRepeatedMeasurement } from '../../../../domain/entities/segment-piece.entity.js';
import {
  QUALITY_BAND_LABELS,
  QUALITY_BANDS,
} from '../../../../domain/value-objects/quality-band.vo.js';
import { qualityFilterQuery, roundMeters } from '../common/quality-filter.dto.js';

export const listSegmentPiecesQuery = z.object(qualityFilterQuery).strict();

const LABELS = QUALITY_BANDS.map((band) => QUALITY_BAND_LABELS[band]) as [string, ...string[]];

/**
 * So `data` no topo: o InteliLens achata o topo e as linhas nas mesmas colunas, e um `month` nos
 * dois lugares virava coluna repetida. O mes esta em cada linha.
 */
export const listSegmentPiecesResponse = z.object({
  data: z
    .array(
      z.object({
        segment_id: z
          .string()
          .describe(
            'Segmento de 100 m, osm_id-segment_id. Pode se repetir, uma linha por divisão.',
          ),
        osm_id: z.number().int().describe('Via no OpenStreetMap.'),
        street: z.string().nullable().describe('Logradouro.'),
        street_meters: z
          .number()
          .int()
          .describe('Extensão do logradouro na cidade no mês, em metros (RN-10).'),
        administrative_division: z
          .string()
          .nullable()
          .describe('Divisão administrativa onde a parte do segmento está (ex.: bairro).'),
        regional_division: z
          .string()
          .nullable()
          .describe('Divisão regional onde a parte do segmento está (ex.: regional).'),
        band: z.enum(QUALITY_BANDS).describe('Faixa de qualidade do segmento no mês (RN-01).'),
        label: z.enum(LABELS).describe('Nome da faixa: Ótimo, Bom, Regular, Ruim ou Péssimo.'),
        rank: z
          .number()
          .int()
          .min(1)
          .max(5)
          .describe('Ordem da faixa, de 1 (Ótimo) a 5 (Péssimo).'),
        meters: z
          .number()
          .int()
          .describe(
            'Extensão desta parte do segmento, em metros; somar não conta nada duas vezes.',
          ),
        month: z.string().describe('Mês de referência, AAAA-MM.'),
        measured_on: z.iso.date().nullable().describe('Data da medição que vale neste mês.'),
        repeated: z
          .boolean()
          .describe('Se a faixa repete a medição de um mês anterior (RN-05, "dado repetido").'),
      }),
    )
    .describe(
      'Uma linha por parte de segmento de 100 m em cada divisão, no mês: o painel soma e filtra no navegador.',
    ),
});

export function toListSegmentPiecesResponse(
  output: ListSegmentPiecesOutput,
): z.infer<typeof listSegmentPiecesResponse> {
  return {
    data: output.pieces.map((piece) => ({
      segment_id: piece.segmentId,
      osm_id: piece.osmId,
      street: piece.street,
      street_meters: roundMeters(piece.streetMeters),
      administrative_division: piece.administrativeDivision,
      regional_division: piece.regionalDivision,
      band: piece.band,
      label: QUALITY_BAND_LABELS[piece.band],
      rank: QUALITY_BANDS.indexOf(piece.band) + 1,
      meters: roundMeters(piece.meters),
      month: piece.month.toString(),
      measured_on: piece.measuredOn,
      repeated: isRepeatedMeasurement(piece),
    })),
  };
}
