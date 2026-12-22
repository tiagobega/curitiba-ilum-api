import type { Clock } from '../../../core/contracts/clock.js';
import type { SegmentPiece } from '../domain/entities/segment-piece.entity.js';
import {
  NoPavementDataError,
  ReferenceMonthNotAvailableError,
  TooManySegmentsError,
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

export interface ListSegmentPiecesInput {
  /** Ausente, o mes padrao (RN-04). */
  readonly month?: ReferenceMonth;
  readonly filter: QualityFilterByName;
}

export interface ListSegmentPiecesOutput {
  readonly month: ReferenceMonth;
  readonly pieces: readonly SegmentPiece[];
}

/**
 * Os segmentos do mes, um por divisao que atravessam, para o painel agregar e filtrar no navegador
 * (spec, "Contrato com o InteliLens"). Um mes inteiro sai numa resposta so, com teto (ADR 0002).
 */
export class ListSegmentPiecesUseCase {
  constructor(
    private readonly repository: PavementQualityRepository,
    private readonly clock: Clock,
    private readonly maxPieces: number,
  ) {}

  async execute(input: ListSegmentPiecesInput): Promise<ListSegmentPiecesOutput> {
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
    const month = input.month ?? defaultReferenceMonth(available, this.clock.now());
    if (month === null) throw new NoPavementDataError();
    if (!available.some((candidate) => candidate.equals(month))) {
      throw new ReferenceMonthNotAvailableError(month);
    }

    const pieces = await this.repository.listSegmentPieces(month, filter, this.maxPieces + 1);
    if (pieces.length > this.maxPieces) throw new TooManySegmentsError(this.maxPieces);
    return { month, pieces };
  }
}
