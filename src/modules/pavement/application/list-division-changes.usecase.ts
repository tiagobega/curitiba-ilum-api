import type { Clock } from '../../../core/contracts/clock.js';
import type { Division } from '../domain/entities/division.entity.js';
import type { PavementQualityRepository } from '../domain/ports/pavement-quality.repository.js';
import { divisionTrends, resolveDivisionLevel } from '../domain/value-objects/division-trend.vo.js';
import type { DivisionSystem } from '../domain/value-objects/quality-filter.vo.js';
import { assess, type Assessment } from '../domain/value-objects/quality-indicator.vo.js';
import { resolveMonthCut, type MonthCutRequest } from '../domain/value-objects/month-cut.vo.js';
import type { ReferenceMonth } from '../domain/value-objects/reference-month.vo.js';

export interface ListDivisionChangesInput extends MonthCutRequest {
  readonly system: DivisionSystem;
  /** Ausente, o nivel mais alto com mais de uma divisao (RF-VG-09). */
  readonly level?: number;
}

export interface DivisionChange {
  readonly division: Division;
  readonly parentName: string | null;
  readonly evaluatedMeters: number;
  readonly criticalMeters: number;
  readonly criticalPct: number | null;
  readonly previousCriticalPct: number | null;
  /** Variacao em p.p. do % em Ruim + Pessimo (RN-07); nula sem um dos meses. */
  readonly changePp: number | null;
  readonly assessment: Assessment | null;
}

export interface ListDivisionChangesOutput {
  readonly month: ReferenceMonth;
  readonly previousMonth: ReferenceMonth | null;
  /** Da maior melhora para a maior piora; sem comparacao, por ultimo. */
  readonly changes: readonly DivisionChange[];
}

/** A variacao da condicao critica de cada divisao contra o mes anterior (RF-VG-09). */
export class ListDivisionChangesUseCase {
  constructor(
    private readonly repository: PavementQualityRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: ListDivisionChangesInput): Promise<ListDivisionChangesOutput> {
    const [available, administrative, regional] = await Promise.all([
      this.repository.listReferenceMonths(),
      this.repository.listDivisionsInUse('administrative'),
      this.repository.listDivisionsInUse('regional'),
    ]);
    const { month, previousMonth, filter } = resolveMonthCut(input, {
      available,
      administrative,
      regional,
      now: this.clock.now(),
    });
    const divisions = input.system === 'administrative' ? administrative : regional;
    const level = resolveDivisionLevel(input.system, divisions, input.level);
    if (level === null) return { month, previousMonth, changes: [] };

    const months = previousMonth === null ? [month] : [month, previousMonth];
    const extents = await this.repository.measureDivisionMonths(input.system, months, filter);
    const changes = divisionTrends(extents, divisions, level, months)
      .map(({ division, parentName, months: [current, previous] }): DivisionChange => {
        const criticalPct = current?.criticalPct ?? null;
        const previousCriticalPct = previous?.criticalPct ?? null;
        const changePp =
          criticalPct === null || previousCriticalPct === null
            ? null
            : criticalPct - previousCriticalPct;
        return {
          division,
          parentName,
          evaluatedMeters: current?.evaluatedMeters ?? 0,
          criticalMeters: current?.criticalMeters ?? 0,
          criticalPct,
          previousCriticalPct,
          changePp,
          assessment: assess('critical_share', changePp),
        };
      })
      .sort(
        (a, b) =>
          (a.changePp ?? Number.MAX_VALUE) - (b.changePp ?? Number.MAX_VALUE) ||
          a.division.name.localeCompare(b.division.name, 'pt-BR'),
      );
    return { month, previousMonth, changes };
  }
}
