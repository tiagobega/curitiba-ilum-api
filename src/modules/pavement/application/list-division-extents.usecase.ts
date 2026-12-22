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
import type { ReferenceMonth } from '../domain/value-objects/reference-month.vo.js';

export interface ListDivisionExtentsInput {
  /** Ausente, todos os meses com dados: o historico inteiro (RF-VG-07). */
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
    private readonly maxRows: number,
  ) {}

  async execute(input: ListDivisionExtentsInput): Promise<ListDivisionExtentsOutput> {
    const [available, administrative, regional] = await Promise.all([
      input.month === undefined ? [] : this.repository.listReferenceMonths(),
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

    const rows = await this.repository.listDivisionExtents(
      month === undefined ? 'all' : [month],
      filter,
      this.maxRows + 1,
    );
    if (rows.length > this.maxRows) throw new TooManyExtentRowsError(this.maxRows);
    return rows;
  }
}
