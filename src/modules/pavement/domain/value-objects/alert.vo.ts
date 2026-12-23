import type { StreetTransition } from '../entities/street-transition.entity.js';
import { summarizeBandChanges, type BandChange } from './band-change.vo.js';
import type { DivisionTrend } from './division-trend.vo.js';
import { QUALITY_BANDS } from './quality-band.vo.js';

/**
 * Os alertas da RN-23 que saem so da faixa de qualidade, na ordem da tabela do requisito. Os outros
 * quatro dependem de deteccoes, recapeamentos ou tempo percorrido, que esta API nao le.
 */
export const ALERT_TYPES = ['sharp_worsening', 'division_continuous_worsening'] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

/** Limites padrao da RN-23 para "Regiao em piora continua". */
export const CONTINUOUS_WORSENING = { consecutiveMonths: 3, minEvaluatedMeters: 1000 } as const;

export interface SharpWorseningAlert {
  readonly type: 'sharp_worsening';
  readonly street: string | null;
  /** Extensao que caiu duas faixas ou mais. */
  readonly meters: number;
  /** As quedas da via, da maior extensao para a menor. */
  readonly changes: readonly BandChange[];
}

export interface DivisionWorseningAlert {
  readonly type: 'division_continuous_worsening';
  readonly division: string;
  /** % em Ruim + Pessimo, do mes mais antigo ao de referencia. */
  readonly criticalPcts: readonly number[];
  readonly increasePp: number;
}

export type Alert = SharpWorseningAlert | DivisionWorseningAlert;

/** Piora brusca: qualquer extensao que caiu duas faixas ou mais, por logradouro. */
export function sharpWorseningAlerts(
  transitions: readonly StreetTransition[],
): readonly SharpWorseningAlert[] {
  const byStreet = new Map<string | null, BandChange[]>();
  for (const change of summarizeBandChanges(transitions).changes) {
    if (change.direction !== 'worsened') continue;
    byStreet.set(change.street, [...(byStreet.get(change.street) ?? []), change]);
  }
  return [...byStreet]
    .map(([street, changes]) => ({
      type: 'sharp_worsening' as const,
      street,
      meters: changes.reduce((sum, { meters }) => sum + meters, 0),
      changes: [...changes].sort(
        (a, b) => b.meters - a.meters || QUALITY_BANDS.indexOf(b.to) - QUALITY_BANDS.indexOf(a.to),
      ),
    }))
    .sort((a, b) => b.meters - a.meters || (a.street ?? '').localeCompare(b.street ?? '', 'pt-BR'));
}

/**
 * Regiao em piora continua. A alta e medida com 1 casa, como o painel mostra (RN-12): 30,01% para
 * 30,04% aparece como 30,0% nos dois meses e nao pode contar como alta.
 */
export function divisionWorseningAlerts(
  trends: readonly DivisionTrend[],
): readonly DivisionWorseningAlert[] {
  return trends
    .flatMap(({ division, months }) => {
      const pcts = months.flatMap(({ criticalPct, evaluatedMeters }) =>
        criticalPct === null || evaluatedMeters < CONTINUOUS_WORSENING.minEvaluatedMeters
          ? []
          : [Math.round(criticalPct * 10) / 10],
      );
      const complete =
        months.length === CONTINUOUS_WORSENING.consecutiveMonths + 1 &&
        pcts.length === months.length;
      const rising = pcts.every((pct, index) => index === 0 || pct > (pcts[index - 1] ?? pct));
      const first = pcts[0];
      const last = pcts.at(-1);
      if (!complete || !rising || first === undefined || last === undefined) return [];
      return [
        {
          type: 'division_continuous_worsening' as const,
          division: division.name,
          criticalPcts: pcts,
          increasePp: last - first,
        },
      ];
    })
    .sort((a, b) => b.increasePp - a.increasePp || a.division.localeCompare(b.division, 'pt-BR'));
}
