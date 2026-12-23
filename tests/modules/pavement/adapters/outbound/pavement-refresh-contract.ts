import type { PavementSourceRepository } from '../../../../../src/modules/pavement/domain/ports/pavement-source.repository.js';
import type { PavementSummaryRepository } from '../../../../../src/modules/pavement/domain/ports/pavement-summary.repository.js';
import type { SummaryPiece } from '../../../../../src/modules/pavement/domain/entities/summary-piece.entity.js';
import { ReferenceMonth } from '../../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';

const NOVEMBER = ReferenceMonth.parse('2026-11');
/** Um mes que a origem nao tem: o que o teste grava nele nao muda o resto da suite. */
const JANUARY = ReferenceMonth.parse('2020-01');

/** O contrato das duas portas da carga, sobre a cidade de `pavement-fixture.ts`. */
export function describePavementRefreshContract(
  name: string,
  repositories: () => Promise<{
    source: PavementSourceRepository;
    summary: PavementSummaryRepository;
  }>,
  options: { readonly skip?: boolean } = {},
): void {
  describe.skipIf(options.skip === true)(`Pavement refresh contract (${name})`, () => {
    it('gives each source month a stable fingerprint', async () => {
      const { source } = await repositories();
      const versions = await source.listMonthVersions();
      expect(versions.map(({ month }) => month.toString()).sort()).toEqual([
        '2026-08',
        '2026-10',
        '2026-11',
      ]);
      expect(new Set(versions.map(({ fingerprint }) => fingerprint)).size).toBe(3);
      const byMonth = (list: typeof versions) =>
        Object.fromEntries(list.map((item) => [item.month.toString(), item.fingerprint]));
      expect(byMonth(await source.listMonthVersions())).toEqual(byMonth(versions));
    });

    it('reads one piece per segment and pair of divisions', async () => {
      const { source } = await repositories();
      const pieces = [...(await source.readMonthPieces(NOVEMBER))].sort(
        (a, b) =>
          a.osmId - b.osmId ||
          (a.administrativeDivisionId ?? 0) - (b.administrativeDivisionId ?? 0),
      );
      const piece = (
        osmId: number,
        street: string,
        administrativeDivisionId: number,
        regionalDivisionId: number,
        band: SummaryPiece['band'],
        meters: number,
        streetMeters: number,
      ): SummaryPiece => ({
        osmId,
        segmentId: 1,
        administrativeDivisionId,
        regionalDivisionId,
        band,
        street,
        streetMeters,
        meters,
        measuredOn: '2026-11-01',
      });
      expect(pieces).toEqual([
        piece(1, 'Rua A', 11, 20, 'good', 60, 100),
        piece(1, 'Rua A', 12, 20, 'good', 40, 100),
        piece(2, 'Rua B', 12, 21, 'very_poor', 100, 100),
        piece(3, 'Rua C', 11, 20, 'fair', 50, 50),
      ]);
      expect(await source.measureEvaluatedMeters(NOVEMBER)).toBe(250);
      expect(await source.readMonthPieces(JANUARY)).toEqual([]);
      expect(await source.measureEvaluatedMeters(JANUARY)).toBe(0);
    });

    it('replaces a month instead of adding to it, nulls included', async () => {
      const { summary } = await repositories();
      const piece: SummaryPiece = {
        osmId: 5_000_000_000,
        segmentId: 1,
        administrativeDivisionId: null,
        regionalDivisionId: null,
        band: 'poor',
        street: null,
        streetMeters: 80,
        meters: 80,
        measuredOn: null,
      };
      await summary.replaceMonth({ month: JANUARY, fingerprint: 'one' }, [piece, piece]);
      expect(await summary.measureLoadedMeters(JANUARY)).toBe(160);
      await summary.replaceMonth({ month: JANUARY, fingerprint: 'two' }, [piece]);
      expect(await summary.measureLoadedMeters(JANUARY)).toBe(80);
      const january = (await summary.listLoadedMonths()).filter(({ month }) =>
        month.equals(JANUARY),
      );
      expect(january.map(({ fingerprint }) => fingerprint)).toEqual(['two']);
    });

    it('registers the same divisions twice without failing', async () => {
      const { source, summary } = await repositories();
      const divisions = await source.listDivisionsInUse('administrative');
      expect(divisions.map(({ id }) => id).sort()).toEqual([10, 11, 12]);
      await summary.registerDivisions(divisions);
      await summary.registerDivisions(divisions);
    });
  });
}
