import type { Clock } from '../../../core/contracts/clock.js';
import type { DivisionExtent } from '../domain/entities/division-extent.entity.js';
import {
  ReferenceMonthNotAvailableError,
  TooManyExtentRowsError,
} from '../domain/errors/pavement.errors.js';
import type { PavementQualityRepository } from '../domain/ports/pavement-quality.repository.js';
import {
  assertValidFilter,
  resolveFilterByName,
  type QualityFilterByName,
} from '../domain/value-objects/quality-filter.vo.js';
import {
  defaultReferenceMonth,
  type ReferenceMonth,
} from '../domain/value-objects/reference-month.vo.js';

export interface ListDivisionExtentsInput {
  /** Ausente, o historico inteiro (RF-VG-07) ate o mes padrao: o mes em apuracao fica fora (RN-04). */
  readonly month?: ReferenceMonth;
  readonly filter: QualityFilterByName;
}

export type ListDivisionExtentsOutput = readonly DivisionExtent[];

/**
 * A extensao de cada faixa por mes e par de divisoes, no recorte. O painel soma e filtra no navegador:
 * cartoes, distribuicao, evolucao mes a mes e recorte por regiao saem da mesma resposta (ADR 0003).
 */
export class ListDivisionExtentsUseCase {
  constructor(
    private readonly repository: PavementQualityRepository,
    private readonly clock: Clock,
    private readonly maxRows: number,
  ) {}

  async execute(input: ListDivisionExtentsInput): Promise<ListDivisionExtentsOutput> {
    const [available, administrative, regional] = await Promise.all([
      this.repository.listReferenceMonths(),
      input.filter.administrativeDivision === undefined
        ? []
        : this.repository.listDivisionsInUse('administrative'),
      input.filter.regionalDivision === undefined
        ? []
        : this.repository.listDivisionsInUse('regional'),
    ]);
    const filter = assertValidFilter(
      resolveFilterByName(input.filter, { administrative, regional }),
    );
    const { month } = input;
    if (month !== undefined && !available.some((candidate) => candidate.equals(month))) {
      throw new ReferenceMonthNotAvailableError(month);
    }

    const latest = month ?? defaultReferenceMonth(available, this.clock.now());
    if (latest === null) return [];
    const rows = await this.repository.listDivisionExtents(
      month === undefined ? available.filter((item) => item.compare(latest) <= 0) : [month],
      filter,
      this.maxRows + 1,
    );
    if (rows.length > this.maxRows) throw new TooManyExtentRowsError(this.maxRows);
    return rows;
  }
}
