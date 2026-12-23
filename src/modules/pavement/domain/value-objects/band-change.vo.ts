import type { StreetTransition } from '../entities/street-transition.entity.js';
import { QUALITY_BANDS, type QualityBand } from './quality-band.vo.js';

/** So muda de faixa quem anda dois niveis ou mais (RN-17): Bom para Regular nao conta. */
const MIN_LEVELS = 2;

export const CHANGE_DIRECTIONS = ['worsened', 'improved'] as const;
export type ChangeDirection = (typeof CHANGE_DIRECTIONS)[number];

export interface BandChange {
  readonly direction: ChangeDirection;
  readonly street: string | null;
  readonly from: QualityBand;
  readonly to: QualityBand;
  readonly meters: number;
}

/** Sem o mes anterior nao ha comparacao: os totais sao nulos, nunca zero. */
export interface BandChangeSummary {
  /** Extensao com faixa nos dois meses: a base dos percentuais (RF-VG-15). */
  readonly comparableMeters: number | null;
  readonly worsenedMeters: number | null;
  readonly worsenedPct: number | null;
  readonly improvedMeters: number | null;
  readonly improvedPct: number | null;
  /** Primeiro o que piorou; em cada sentido, da maior extensao para a menor. */
  readonly changes: readonly BandChange[];
}

export const NO_COMPARISON: BandChangeSummary = {
  comparableMeters: null,
  worsenedMeters: null,
  worsenedPct: null,
  improvedMeters: null,
  improvedPct: null,
  changes: [],
};

/** Desempate de transicoes com a mesma extensao: a que termina pior primeiro. Fixa a ordem da resposta. */
export function compareTransitions(
  a: { readonly from: QualityBand; readonly to: QualityBand },
  b: { readonly from: QualityBand; readonly to: QualityBand },
): number {
  return (
    QUALITY_BANDS.indexOf(b.to) - QUALITY_BANDS.indexOf(a.to) ||
    QUALITY_BANDS.indexOf(a.from) - QUALITY_BANDS.indexOf(b.from)
  );
}

function directionOf(from: QualityBand, to: QualityBand): ChangeDirection | null {
  const levels = QUALITY_BANDS.indexOf(to) - QUALITY_BANDS.indexOf(from);
  if (Math.abs(levels) < MIN_LEVELS) return null;
  return levels > 0 ? 'worsened' : 'improved';
}

/** As mudancas de faixa do mes, por logradouro e transicao (RN-17, RF-VG-15). */
export function summarizeBandChanges(transitions: readonly StreetTransition[]): BandChangeSummary {
  let comparableMeters = 0;
  const changes: BandChange[] = [];
  for (const { street, band, previousBand, meters } of transitions) {
    if (previousBand === null) continue;
    comparableMeters += meters;
    const direction = directionOf(previousBand, band);
    if (direction !== null) {
      changes.push({ direction, street, from: previousBand, to: band, meters });
    }
  }
  const metersOf = (direction: ChangeDirection) =>
    changes.reduce((sum, change) => sum + (change.direction === direction ? change.meters : 0), 0);
  const pct = (meters: number) => (comparableMeters > 0 ? (meters / comparableMeters) * 100 : null);
  const worsenedMeters = metersOf('worsened');
  const improvedMeters = metersOf('improved');
  return {
    comparableMeters,
    worsenedMeters,
    worsenedPct: pct(worsenedMeters),
    improvedMeters,
    improvedPct: pct(improvedMeters),
    changes: changes.sort(
      (a, b) =>
        CHANGE_DIRECTIONS.indexOf(a.direction) - CHANGE_DIRECTIONS.indexOf(b.direction) ||
        b.meters - a.meters ||
        (a.street ?? '').localeCompare(b.street ?? '', 'pt-BR') ||
        compareTransitions(a, b),
    ),
  };
}
