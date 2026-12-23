import type { Division } from '../../../domain/entities/division.entity.js';
import type { SummaryPiece } from '../../../domain/entities/summary-piece.entity.js';
import type { PavementSummaryRepository } from '../../../domain/ports/pavement-summary.repository.js';
import type { MonthVersion } from '../../../domain/value-objects/month-version.vo.js';
import type { ReferenceMonth } from '../../../domain/value-objects/reference-month.vo.js';

/** Implementacao em memoria, com o mesmo contrato observavel da do Postgres. */
export class PavementSummaryRepositoryMemory implements PavementSummaryRepository {
  private readonly months = new Map<
    string,
    { version: MonthVersion; pieces: readonly SummaryPiece[] }
  >();
  private readonly divisions = new Map<string, Division>();

  listLoadedMonths(): Promise<readonly MonthVersion[]> {
    return Promise.resolve([...this.months.values()].map(({ version }) => version));
  }

  registerDivisions(divisions: readonly Division[]): Promise<void> {
    for (const division of divisions) {
      this.divisions.set(`${division.system}:${String(division.id)}`, division);
    }
    return Promise.resolve();
  }

  replaceMonth(version: MonthVersion, pieces: readonly SummaryPiece[]): Promise<void> {
    this.months.set(version.month.toString(), { version, pieces });
    return Promise.resolve();
  }

  measureLoadedMeters(month: ReferenceMonth): Promise<number> {
    const pieces = this.months.get(month.toString())?.pieces ?? [];
    return Promise.resolve(pieces.reduce((sum, { meters }) => sum + meters, 0));
  }
}
