import { z } from 'zod';
import type {
  ListStreetsInput,
  ListStreetsOutput,
} from '../../../../application/list-streets.usecase.js';
import type { QualityBand } from '../../../../domain/value-objects/quality-band.vo.js';
import {
  qualityFilterQuery,
  roundMeters,
  roundPct,
  toQualityFilterInput,
} from '../common/quality-filter.dto.js';

export const listStreetsQuery = z
  .object({
    ...qualityFilterQuery,
    search: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Parte do nome do logradouro, sem diferenciar caixa e acento (RF-COM-06).'),
    top: z.coerce
      .number()
      .int()
      .min(1)
      .max(1000)
      .optional()
      .describe('Só as primeiras posições do ranking; o painel usa 20 (RF-VG-06).'),
  })
  .strict();

export function toListStreetsInput(query: z.output<typeof listStreetsQuery>): ListStreetsInput {
  return {
    ...toQualityFilterInput(query),
    ...(query.search === undefined ? {} : { search: query.search }),
    ...(query.top === undefined ? {} : { top: query.top }),
  };
}

const extension = (name: string) =>
  z.number().int().describe(`Extensão do logradouro em ${name}, em metros.`);

/** So `data` no topo: o InteliLens achata topo e linhas nas mesmas colunas. */
export const listStreetsResponse = z.object({
  data: z
    .array(
      z.object({
        month: z.string().describe('Mês de referência, AAAA-MM.'),
        critical_rank: z
          .number()
          .int()
          .min(1)
          .nullable()
          .describe(
            'Posição entre as ruas mais críticas do recorte (RF-VG-06); nula para segmentos sem nome.',
          ),
        street: z.string().nullable().describe('Logradouro; nulo para segmentos sem nome.'),
        street_meters: z
          .number()
          .int()
          .describe('Extensão do logradouro na cidade no mês, em metros (RN-10).'),
        critical_share_pct: z
          .number()
          .describe('% da extensão do logradouro no recorte em Ruim + Péssimo.'),
        // `extension_` de proposito: o cartao do InteliLens so soma colunas com nome de quantidade.
        extension_meters: z
          .number()
          .int()
          .describe('Extensão do logradouro no recorte, em metros: a soma das cinco faixas.'),
        extension_excellent_meters: extension('Ótimo'),
        extension_good_meters: extension('Bom'),
        extension_fair_meters: extension('Regular'),
        extension_poor_meters: extension('Ruim'),
        extension_very_poor_meters: extension('Péssimo'),
        extension_critical_meters: extension('Ruim + Péssimo'),
      }),
    )
    .describe('Uma linha por logradouro, na ordem do ranking de ruas mais críticas.'),
});

export function toListStreetsResponse(
  output: ListStreetsOutput,
): z.infer<typeof listStreetsResponse> {
  return {
    data: output.streets.map((summary) => {
      const meters = (band: QualityBand) => roundMeters(summary.extents[band]);
      const critical = meters('poor') + meters('very_poor');
      return {
        month: output.month.toString(),
        critical_rank: summary.criticalRank,
        street: summary.street,
        street_meters: roundMeters(summary.streetMeters),
        critical_share_pct: roundPct(summary.criticalPct),
        // O total soma as faixas ja arredondadas: em cada linha elas fecham com ele (RF-EG-05).
        extension_meters: meters('excellent') + meters('good') + meters('fair') + critical,
        extension_excellent_meters: meters('excellent'),
        extension_good_meters: meters('good'),
        extension_fair_meters: meters('fair'),
        extension_poor_meters: meters('poor'),
        extension_very_poor_meters: meters('very_poor'),
        extension_critical_meters: critical,
      };
    }),
  };
}
