import type { Clock } from '../../../core/contracts/clock.js';
import type { PavementQualityRepository } from '../domain/ports/pavement-quality.repository.js';
import {
  defaultReferenceMonth,
  type ReferenceMonth,
} from '../domain/value-objects/reference-month.vo.js';

export interface ListReferenceMonthsOutput {
  /** Do mais recente para o mais antigo. */
  readonly months: readonly ReferenceMonth[];
  /** O mes em que o painel abre (RN-04); nulo sem dados. */
  readonly defaultMonth: ReferenceMonth | null;
}

/** Os meses de referencia com dados, para o seletor de periodo (RF-COM-02). */
export class ListReferenceMonthsUseCase {
  constructor(
    private readonly repository: PavementQualityRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<ListReferenceMonthsOutput> {
    const months = await this.repository.listReferenceMonths();
    return {
      months: [...months].sort((a, b) => b.compare(a)),
      defaultMonth: defaultReferenceMonth(months, this.clock.now()),
    };
  }
}
