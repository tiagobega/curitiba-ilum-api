import type { Division } from '../../../domain/entities/division.entity.js';
import type { SummaryPiece } from '../../../domain/entities/summary-piece.entity.js';
import type { PavementSourceRepository } from '../../../domain/ports/pavement-source.repository.js';
import type { MonthVersion } from '../../../domain/value-objects/month-version.vo.js';
import type { DivisionSystem } from '../../../domain/value-objects/quality-filter.vo.js';
import { ReferenceMonth } from '../../../domain/value-objects/reference-month.vo.js';
import {
  PavementQualityRepositoryMemory,
  type MemoryPavementData,
  type MemorySegmentMonth,
} from './pavement-quality.repository.memory.js';

/** A origem em memoria, sobre os mesmos dados do repositorio de leitura. `data` pode mudar. */
export class PavementSourceRepositoryMemory implements PavementSourceRepository {
  constructor(public data: MemoryPavementData = { segments: [], divisions: [] }) {}

  listMonthVersions(): Promise<readonly MonthVersion[]> {
    const months = new Set(this.data.segments.map(({ month }) => month));
    return Promise.resolve(
      [...months].map((month) => ({
        month: ReferenceMonth.parse(month),
        fingerprint: JSON.stringify(this.segmentsOf(month)),
      })),
    );
  }

  listDivisionsInUse(system: DivisionSystem): Promise<readonly Division[]> {
    return new PavementQualityRepositoryMemory(this.data).listDivisionsInUse(system);
  }

  readMonthPieces(month: ReferenceMonth): Promise<readonly SummaryPiece[]> {
    const segments = this.segmentsOf(month.toString());
    const streets = new Map<string | null, number>();
    for (const { street, stretches } of segments) {
      const meters = stretches.reduce((sum, { length }) => sum + length, 0);
      streets.set(street, (streets.get(street) ?? 0) + meters);
    }
    return Promise.resolve(
      segments.flatMap((segment) => {
        const pieces = new Map<string, SummaryPiece>();
        for (const stretch of segment.stretches) {
          const { administrativeDivisionId, regionalDivisionId, length } = stretch;
          const key = JSON.stringify([administrativeDivisionId, regionalDivisionId]);
          pieces.set(key, {
            osmId: segment.osmId,
            segmentId: segment.segmentId,
            administrativeDivisionId,
            regionalDivisionId,
            band: segment.band,
            street: segment.street,
            streetMeters: streets.get(segment.street) ?? 0,
            meters: (pieces.get(key)?.meters ?? 0) + length,
            measuredOn: segment.measuredOn ?? month.firstDay(),
          });
        }
        return [...pieces.values()];
      }),
    );
  }

  measureEvaluatedMeters(month: ReferenceMonth): Promise<number> {
    return Promise.resolve(
      this.segmentsOf(month.toString())
        .flatMap(({ stretches }) => stretches)
        .reduce((sum, { length }) => sum + length, 0),
    );
  }

  private segmentsOf(month: string): readonly MemorySegmentMonth[] {
    return this.data.segments.filter((segment) => segment.month === month);
  }
}
