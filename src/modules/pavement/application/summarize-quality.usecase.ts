import type { Clock } from '../../../core/contracts/clock.js';
import {
  NoPavementDataError,
  ReferenceMonthNotAvailableError,
} from '../domain/errors/pavement.errors.js';
import type { PavementQualityRepository } from '../domain/ports/pavement-quality.repository.js';
import {
  assertValidFilter,
  type QualityFilter,
} from '../domain/value-objects/quality-filter.vo.js';
import {
  summarizeQuality,
  type QualitySummary,
} from '../domain/value-objects/quality-summary.vo.js';
import {
  defaultReferenceMonth,
  type ReferenceMonth,
} from '../domain/value-objects/reference-month.vo.js';

export interface SummarizeQualityInput {
  /** Ausente, o mes padrao (RN-04). */
  readonly month?: ReferenceMonth;
  readonly filter: QualityFilter;
}

export type SummarizeQualityOutput = QualitySummary;

/**
 * Os cartoes de resumo e a distribuicao por faixa do recorte (RF-VG-02 a 05), comparados com o mes
 * imediatamente anterior (RN-07) quando ele tem dados.
 */
export class SummarizeQualityUseCase {
  constructor(
    private readonly repository: PavementQualityRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: SummarizeQualityInput): Promise<SummarizeQualityOutput> {
    const filter = assertValidFilter(input.filter);
    const available = await this.repository.listReferenceMonths();
    const month = input.month ?? defaultReferenceMonth(available, this.clock.now());
    if (month === null) throw new NoPavementDataError();
    if (!available.some((candidate) => candidate.equals(month))) {
      throw new ReferenceMonthNotAvailableError(month);
    }

    const previousMonth = month.previous();
    const hasPrevious = available.some((candidate) => candidate.equals(previousMonth));
    const [current, previous] = await Promise.all([
      this.repository.measureBandExtents(month, filter),
      hasPrevious ? this.repository.measureBandExtents(previousMonth, filter) : null,
    ]);

    return summarizeQuality(
      { month, extents: current },
      previous === null ? null : { month: previousMonth, extents: previous },
    );
  }
}
