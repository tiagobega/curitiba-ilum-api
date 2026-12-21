import {
  QUALITY_BANDS,
  QUALITY_GROUPS,
  type BandExtents,
  type QualityBand,
  type QualityGroup,
} from './quality-band.vo.js';
import type { ReferenceMonth } from './reference-month.vo.js';

export interface BandShare {
  readonly meters: number;
  /** % da extensao avaliada do recorte (RN-06); nulo sem extensao avaliada. */
  readonly sharePct: number | null;
}

export interface GroupShare extends BandShare {
  /** Variacao em pontos percentuais contra o mes anterior (RN-07); nula sem base de comparacao. */
  readonly sharePctChangePp: number | null;
}

/** Os cartoes de resumo e a distribuicao por faixa (RF-VG-02 a 05). */
export interface QualitySummary {
  readonly month: ReferenceMonth;
  /** O mes comparado, quando ele tem dados. */
  readonly previousMonth: ReferenceMonth | null;
  readonly evaluatedMeters: number;
  /** Variacao em % da extensao avaliada (RN-07); nula sem base de comparacao. */
  readonly evaluatedMetersChangePct: number | null;
  readonly bands: Readonly<Record<QualityBand, BandShare>>;
  readonly groups: Readonly<Record<QualityGroup, GroupShare>>;
}

function total(extents: BandExtents): number {
  return QUALITY_BANDS.reduce((sum, band) => sum + extents[band], 0);
}

function share(meters: number, evaluated: number): number | null {
  return evaluated > 0 ? (meters / evaluated) * 100 : null;
}

function groupMeters(extents: BandExtents, group: QualityGroup): number {
  return QUALITY_GROUPS[group].reduce((sum: number, band) => sum + extents[band], 0);
}

/**
 * Monta o resumo de um mes, comparado com o mes anterior quando ele existe. A base dos percentuais e
 * sempre a extensao avaliada do proprio recorte (RN-06), entao as cinco faixas somam 100%.
 */
export function summarizeQuality(
  current: { readonly month: ReferenceMonth; readonly extents: BandExtents },
  previous: { readonly month: ReferenceMonth; readonly extents: BandExtents } | null,
): QualitySummary {
  const evaluated = total(current.extents);
  const previousEvaluated = previous === null ? 0 : total(previous.extents);
  const comparable = previous !== null && previousEvaluated > 0;

  const bands = Object.fromEntries(
    QUALITY_BANDS.map((band) => [
      band,
      { meters: current.extents[band], sharePct: share(current.extents[band], evaluated) },
    ]),
  ) as Record<QualityBand, BandShare>;

  const groups = Object.fromEntries(
    (Object.keys(QUALITY_GROUPS) as QualityGroup[]).map((group) => {
      const meters = groupMeters(current.extents, group);
      const sharePct = share(meters, evaluated);
      const previousSharePct = comparable
        ? share(groupMeters(previous.extents, group), previousEvaluated)
        : null;
      return [
        group,
        {
          meters,
          sharePct,
          sharePctChangePp:
            sharePct !== null && previousSharePct !== null ? sharePct - previousSharePct : null,
        },
      ];
    }),
  ) as Record<QualityGroup, GroupShare>;

  return {
    month: current.month,
    previousMonth: previous?.month ?? null,
    evaluatedMeters: evaluated,
    evaluatedMetersChangePct: comparable
      ? ((evaluated - previousEvaluated) / previousEvaluated) * 100
      : null,
    bands,
    groups,
  };
}
