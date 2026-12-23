import type { Clock } from '../../../core/contracts/clock.js';
import { TooManyStreetRowsError } from '../domain/errors/pavement.errors.js';
import type { PavementQualityRepository } from '../domain/ports/pavement-quality.repository.js';
import {
  NO_COMPARISON,
  summarizeBandChanges,
  type BandChangeSummary,
} from '../domain/value-objects/band-change.vo.js';
import { resolveMonthCut, type MonthCutRequest } from '../domain/value-objects/month-cut.vo.js';
import type { ReferenceMonth } from '../domain/value-objects/reference-month.vo.js';

export type ListBandChangesInput = MonthCutRequest;

export interface ListBandChangesOutput extends BandChangeSummary {
  readonly month: ReferenceMonth;
  readonly previousMonth: ReferenceMonth | null;
}

/** O que piorou ou melhorou duas faixas ou mais desde o mes anterior (RN-17, RF-VG-15). */
export class ListBandChangesUseCase {
  constructor(
    private readonly repository: PavementQualityRepository,
    private readonly clock: Clock,
    private readonly maxRows: number,
  ) {}

  async execute(input: ListBandChangesInput): Promise<ListBandChangesOutput> {
    const [available, administrative, regional] = await Promise.all([
      this.repository.listReferenceMonths(),
      input.filter.administrativeDivision === undefined
        ? []
        : this.repository.listDivisionsInUse('administrative'),
      input.filter.regionalDivision === undefined
        ? []
        : this.repository.listDivisionsInUse('regional'),
    ]);
    const { month, previousMonth, filter } = resolveMonthCut(input, {
      available,
      administrative,
      regional,
      now: this.clock.now(),
    });
    if (previousMonth === null) return { month, previousMonth, ...NO_COMPARISON };
    const rows = await this.repository.measureStreetTransitions(
      month,
      previousMonth,
      filter,
      this.maxRows + 1,
    );
    if (rows.length > this.maxRows) throw new TooManyStreetRowsError(this.maxRows);
    return { month, previousMonth, ...summarizeBandChanges(rows) };
  }
}
