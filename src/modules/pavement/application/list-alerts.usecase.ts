import type { Clock } from '../../../core/contracts/clock.js';
import type { StreetTransition } from '../domain/entities/street-transition.entity.js';
import { TooManyStreetRowsError } from '../domain/errors/pavement.errors.js';
import type { PavementQualityRepository } from '../domain/ports/pavement-quality.repository.js';
import {
  CONTINUOUS_WORSENING,
  divisionWorseningAlerts,
  sharpWorseningAlerts,
  type Alert,
} from '../domain/value-objects/alert.vo.js';
import { divisionTrends, resolveDivisionLevel } from '../domain/value-objects/division-trend.vo.js';
import type { DivisionSystem } from '../domain/value-objects/quality-filter.vo.js';
import {
  resolveMonthCut,
  type MonthCut,
  type MonthCutRequest,
} from '../domain/value-objects/month-cut.vo.js';
import type { ReferenceMonth } from '../domain/value-objects/reference-month.vo.js';

export interface ListAlertsInput extends MonthCutRequest {
  /** O sistema e o nivel do alerta de regiao (RN-23); sem nivel, o padrao do painel. */
  readonly system: DivisionSystem;
  readonly level?: number;
}

export interface ListAlertsOutput {
  readonly month: ReferenceMonth;
  /** Na ordem da tabela da RN-23 e, em cada tipo, do maior valor para o menor. */
  readonly alerts: readonly Alert[];
}

/** Os alertas do mes que saem so da faixa de qualidade (RN-23, RF-AL-01). */
export class ListAlertsUseCase {
  constructor(
    private readonly repository: PavementQualityRepository,
    private readonly clock: Clock,
    private readonly maxRows: number,
  ) {}

  async execute(input: ListAlertsInput): Promise<ListAlertsOutput> {
    const [available, administrative, regional] = await Promise.all([
      this.repository.listReferenceMonths(),
      this.repository.listDivisionsInUse('administrative'),
      this.repository.listDivisionsInUse('regional'),
    ]);
    const cut = resolveMonthCut(input, {
      available,
      administrative,
      regional,
      now: this.clock.now(),
    });
    const divisions = input.system === 'administrative' ? administrative : regional;
    const level = resolveDivisionLevel(input.system, divisions, input.level);
    const months = consecutiveMonths(cut.month, available);
    const [transitions, extents] = await Promise.all([
      this.transitionsOf(cut),
      level === null || months === null
        ? []
        : this.repository.measureDivisionMonths(input.system, months, cut.filter),
    ]);
    return {
      month: cut.month,
      alerts: [
        ...sharpWorseningAlerts(transitions),
        ...(level === null || months === null
          ? []
          : divisionWorseningAlerts(divisionTrends(extents, divisions, level, months))),
      ],
    };
  }

  private async transitionsOf(cut: MonthCut): Promise<readonly StreetTransition[]> {
    if (cut.previousMonth === null) return [];
    const rows = await this.repository.measureStreetTransitions(
      cut.month,
      cut.previousMonth,
      cut.filter,
      this.maxRows + 1,
    );
    if (rows.length > this.maxRows) throw new TooManyStreetRowsError(this.maxRows);
    return rows;
  }
}

/** Os meses seguidos que a piora continua compara, do mais antigo ao atual; nulo se faltar algum. */
function consecutiveMonths(
  month: ReferenceMonth,
  available: readonly ReferenceMonth[],
): readonly ReferenceMonth[] | null {
  const months = [month];
  for (let index = 0; index < CONTINUOUS_WORSENING.consecutiveMonths; index += 1) {
    const previous = (months[0] ?? month).previous();
    if (!available.some((candidate) => candidate.equals(previous))) return null;
    months.unshift(previous);
  }
  return months;
}
