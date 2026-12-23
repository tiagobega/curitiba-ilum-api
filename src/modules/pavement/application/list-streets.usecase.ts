import type { Clock } from '../../../core/contracts/clock.js';
import { TooManyStreetRowsError } from '../domain/errors/pavement.errors.js';
import type { PavementQualityRepository } from '../domain/ports/pavement-quality.repository.js';
import { resolveMonthCut, type MonthCutRequest } from '../domain/value-objects/month-cut.vo.js';
import type { ReferenceMonth } from '../domain/value-objects/reference-month.vo.js';
import {
  matchesStreetSearch,
  summarizeStreets,
  type StreetSummary,
} from '../domain/value-objects/street-summary.vo.js';

export interface ListStreetsInput extends MonthCutRequest {
  /** Parte do nome, sem diferenciar caixa e acento (RF-COM-06). */
  readonly search?: string;
  /** So as primeiras posicoes do ranking (RF-VG-06). */
  readonly top?: number;
}

export interface ListStreetsOutput {
  readonly month: ReferenceMonth;
  readonly streets: readonly StreetSummary[];
}

/** Os logradouros do recorte, por faixa, ja no ranking de "Ruas mais criticas" (RF-EG-05, RF-VG-06). */
export class ListStreetsUseCase {
  constructor(
    private readonly repository: PavementQualityRepository,
    private readonly clock: Clock,
    private readonly maxRows: number,
  ) {}

  async execute(input: ListStreetsInput): Promise<ListStreetsOutput> {
    const [available, administrative, regional] = await Promise.all([
      this.repository.listReferenceMonths(),
      input.filter.administrativeDivision === undefined
        ? []
        : this.repository.listDivisionsInUse('administrative'),
      input.filter.regionalDivision === undefined
        ? []
        : this.repository.listDivisionsInUse('regional'),
    ]);
    const { month, filter } = resolveMonthCut(input, {
      available,
      administrative,
      regional,
      now: this.clock.now(),
    });
    const rows = await this.repository.measureStreetTransitions(
      month,
      null,
      filter,
      this.maxRows + 1,
    );
    if (rows.length > this.maxRows) throw new TooManyStreetRowsError(this.maxRows);
    // A posicao e do recorte inteiro: buscar uma rua nao a faz virar a primeira.
    const { search, top } = input;
    const streets = summarizeStreets(rows).filter(
      ({ street, criticalRank }) =>
        (search === undefined || matchesStreetSearch(street, search)) &&
        (top === undefined || (criticalRank !== null && criticalRank <= top)),
    );
    return { month, streets };
  }
}
