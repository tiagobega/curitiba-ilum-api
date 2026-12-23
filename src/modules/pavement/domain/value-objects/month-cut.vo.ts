import type { Division } from '../entities/division.entity.js';
import { NoPavementDataError, ReferenceMonthNotAvailableError } from '../errors/pavement.errors.js';
import {
  assertValidFilter,
  resolveFilterByName,
  type QualityFilter,
  type QualityFilterByName,
} from './quality-filter.vo.js';
import { defaultReferenceMonth, type ReferenceMonth } from './reference-month.vo.js';

/** O recorte de um mes, como o painel o pede. */
export interface MonthCutRequest {
  /** Ausente, o mes padrao (RN-04). */
  readonly month?: ReferenceMonth;
  readonly filter: QualityFilterByName;
}

export interface MonthCut {
  readonly month: ReferenceMonth;
  /** O mes imediatamente anterior (RN-07); nulo quando ele nao tem dados. */
  readonly previousMonth: ReferenceMonth | null;
  readonly filter: QualityFilter;
}

/** Resolve mes, mes comparado e filtros contra o que a cidade tem. */
export function resolveMonthCut(
  request: MonthCutRequest,
  city: {
    readonly available: readonly ReferenceMonth[];
    readonly administrative: readonly Division[];
    readonly regional: readonly Division[];
    readonly now: Date;
  },
): MonthCut {
  const filter = assertValidFilter(resolveFilterByName(request.filter, city));
  const month = request.month ?? defaultReferenceMonth(city.available, city.now);
  if (month === null) throw new NoPavementDataError();
  const has = (wanted: ReferenceMonth) =>
    city.available.some((candidate) => candidate.equals(wanted));
  if (!has(month)) throw new ReferenceMonthNotAvailableError(month);
  const previous = month.previous();
  return { month, previousMonth: has(previous) ? previous : null, filter };
}
