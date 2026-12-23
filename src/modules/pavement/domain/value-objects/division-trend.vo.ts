import type { DivisionMonthExtent } from '../entities/division-month-extent.entity.js';
import type { Division } from '../entities/division.entity.js';
import { UnknownDivisionLevelError } from '../errors/pavement.errors.js';
import { qualityGroupOf } from './quality-band.vo.js';
import type { DivisionSystem } from './quality-filter.vo.js';
import type { ReferenceMonth } from './reference-month.vo.js';

/** A condicao critica de uma divisao num mes. */
export interface DivisionMonth {
  readonly evaluatedMeters: number;
  readonly criticalMeters: number;
  /** % da extensao avaliada da divisao em Ruim + Pessimo (RN-06); nulo sem extensao no mes. */
  readonly criticalPct: number | null;
}

export interface DivisionTrend {
  readonly division: Division;
  readonly parentName: string | null;
  /** Um item por mes pedido, na mesma ordem. */
  readonly months: readonly DivisionMonth[];
}

/**
 * O nivel que o painel mostra quando ninguem escolhe um: o mais alto com mais de uma divisao. O nivel
 * do municipio tem uma linha so e nao compara nada (RF-VG-09).
 */
function defaultDivisionLevel(divisions: readonly Division[]): number | null {
  const levels = [...new Set(divisions.map(({ level }) => level))].sort((a, b) => a - b);
  return (
    levels.find((level) => divisions.filter((item) => item.level === level).length > 1) ??
    levels[0] ??
    null
  );
}

/** O nivel pedido, se a cidade o tem; ausente, o padrao do painel. Nulo sem nenhuma divisao. */
export function resolveDivisionLevel(
  system: DivisionSystem,
  divisions: readonly Division[],
  level: number | undefined,
): number | null {
  if (level === undefined) return defaultDivisionLevel(divisions);
  if (!divisions.some((division) => division.level === level)) {
    throw new UnknownDivisionLevelError(system, level);
  }
  return level;
}

/**
 * Soma a extensao de cada divisao na ancestral do nivel pedido, mes a mes. Trecho sem divisao nesse
 * nivel nao entra em nenhuma linha.
 */
export function divisionTrends(
  extents: readonly DivisionMonthExtent[],
  divisions: readonly Division[],
  level: number,
  months: readonly ReferenceMonth[],
): readonly DivisionTrend[] {
  const byId = new Map(divisions.map((division) => [division.id, division]));
  const atLevel = (id: number | null): Division | null => {
    const visited = new Set<number>();
    let current = id === null ? undefined : byId.get(id);
    while (current !== undefined && !visited.has(current.id)) {
      if (current.level === level) return current;
      visited.add(current.id);
      current = current.parentId === null ? undefined : byId.get(current.parentId);
    }
    return null;
  };

  const totals = new Map<number, { evaluated: number; critical: number }[]>();
  for (const { month, divisionId, band, meters } of extents) {
    const division = atLevel(divisionId);
    const index = months.findIndex((candidate) => candidate.equals(month));
    if (division === null || index < 0) continue;
    const perMonth = totals.get(division.id) ?? months.map(() => ({ evaluated: 0, critical: 0 }));
    totals.set(division.id, perMonth);
    const total = perMonth[index];
    if (total === undefined) continue;
    total.evaluated += meters;
    if (qualityGroupOf(band) === 'critical') total.critical += meters;
  }

  return [...totals].flatMap(([id, perMonth]) => {
    const division = byId.get(id);
    if (division === undefined) return [];
    return [
      {
        division,
        parentName: division.parentId === null ? null : (byId.get(division.parentId)?.name ?? null),
        months: perMonth.map(({ evaluated, critical }) => ({
          evaluatedMeters: evaluated,
          criticalMeters: critical,
          criticalPct: evaluated > 0 ? (critical / evaluated) * 100 : null,
        })),
      },
    ];
  });
}
