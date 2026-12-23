import type { StreetTransition } from '../entities/street-transition.entity.js';
import {
  emptyBandExtents,
  QUALITY_BANDS,
  QUALITY_GROUPS,
  type BandExtents,
} from './quality-band.vo.js';
import { normalizeDivisionName } from './quality-filter.vo.js';

/** Um logradouro no recorte: a linha da tabela (RF-EG-05) e do ranking (RF-VG-06). */
export interface StreetSummary {
  /** Nulo para os segmentos sem nome: eles contam na extensao, mas nao no ranking. */
  readonly street: string | null;
  /** Extensao do logradouro na cidade, no mes (RN-10). */
  readonly streetMeters: number;
  readonly extents: BandExtents;
  /** % da extensao do logradouro no recorte em Ruim + Pessimo (RN-03, RN-06). */
  readonly criticalPct: number;
  /** Posicao em "Ruas mais criticas", a partir de 1; nula sem nome. */
  readonly criticalRank: number | null;
}

/**
 * Agrupa por logradouro e ordena pelo % em Ruim + Pessimo; no empate, a via mais extensa primeiro
 * (RF-VG-06). O nome desempata o resto, para a posicao nao variar entre chamadas.
 */
export function summarizeStreets(
  transitions: readonly StreetTransition[],
): readonly StreetSummary[] {
  const byStreet = new Map<
    string | null,
    { streetMeters: number; extents: ReturnType<typeof emptyBandExtents> }
  >();
  for (const { street, streetMeters, band, meters } of transitions) {
    const entry = byStreet.get(street) ?? { streetMeters, extents: emptyBandExtents() };
    entry.extents[band] += meters;
    byStreet.set(street, entry);
  }
  const summaries = [...byStreet]
    .map(([street, { streetMeters, extents }]) => {
      const evaluated = QUALITY_BANDS.reduce((sum, band) => sum + extents[band], 0);
      const critical = QUALITY_GROUPS.critical.reduce((sum, band) => sum + extents[band], 0);
      return {
        street,
        streetMeters,
        extents,
        criticalPct: evaluated > 0 ? (critical / evaluated) * 100 : 0,
      };
    })
    .sort(
      (a, b) =>
        Number(a.street === null) - Number(b.street === null) ||
        b.criticalPct - a.criticalPct ||
        b.streetMeters - a.streetMeters ||
        (a.street ?? '').localeCompare(b.street ?? '', 'pt-BR'),
    );
  return summaries.map((summary, index) => ({
    ...summary,
    criticalRank: summary.street === null ? null : index + 1,
  }));
}

/** A busca encontra parte do nome e ignora caixa e acento (RF-COM-06). */
export function matchesStreetSearch(street: string | null, search: string): boolean {
  return street !== null && normalizeDivisionName(street).includes(normalizeDivisionName(search));
}
