import type { PavementQualityRepository } from '../../../../../src/modules/pavement/domain/ports/pavement-quality.repository.js';
import {
  NO_FILTER,
  type QualityFilter,
} from '../../../../../src/modules/pavement/domain/value-objects/quality-filter.vo.js';
import { ReferenceMonth } from '../../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';

const NOVEMBER = ReferenceMonth.parse('2026-11');
const OCTOBER = ReferenceMonth.parse('2026-10');

function filter(overrides: Partial<QualityFilter>): QualityFilter {
  return { ...NO_FILTER, ...overrides };
}

/**
 * O contrato observavel da porta, sobre a cidade de `pavement-fixture.ts`. A memoria e o Postgres
 * passam pela mesma suite: e ela que prova que a memoria nao mente (docs/padroes/07).
 */
export function describePavementQualityContract(
  name: string,
  repository: () => Promise<PavementQualityRepository>,
  options: { readonly skip?: boolean } = {},
): void {
  describe.skipIf(options.skip === true)(`PavementQualityRepository contract (${name})`, () => {
    it('lists the reference months that have data', async () => {
      const months = await (await repository()).listReferenceMonths();
      expect(months.map(String).sort()).toEqual(['2026-08', '2026-10', '2026-11']);
    });

    it('lists the divisions in use with their ancestors, and not the unused ones', async () => {
      const administrative = await (await repository()).listDivisionsInUse('administrative');
      expect(administrative.map(({ id }) => id).sort()).toEqual([10, 11, 12]);
      expect(administrative.find(({ id }) => id === 11)).toEqual({
        system: 'administrative',
        id: 11,
        name: 'Bom Retiro',
        nickname: null,
        level: 2,
        levelName: 'Bairro',
        parentId: 10,
      });
      const regional = await (await repository()).listDivisionsInUse('regional');
      expect(regional.map(({ id }) => id).sort()).toEqual([20, 21]);
    });

    it('sums the 10 m stretches of every segment into its band', async () => {
      expect(await (await repository()).measureBandExtents(NOVEMBER, NO_FILTER)).toEqual({
        excellent: 0,
        good: 100,
        fair: 50,
        poor: 0,
        very_poor: 100,
      });
    });

    it('splits a segment across the divisions its stretches fall in', async () => {
      const extents = await (
        await repository()
      ).measureBandExtents(NOVEMBER, filter({ administrativeDivisionIds: [11] }));
      expect(extents).toEqual({ excellent: 0, good: 60, fair: 50, poor: 0, very_poor: 0 });
    });

    it('includes the descendants of a selected division', async () => {
      const extents = await (
        await repository()
      ).measureBandExtents(NOVEMBER, filter({ administrativeDivisionIds: [10] }));
      expect(extents).toEqual({ excellent: 0, good: 100, fair: 50, poor: 0, very_poor: 100 });
    });

    it('combines administrative and regional filters', async () => {
      const extents = await (
        await repository()
      ).measureBandExtents(
        NOVEMBER,
        filter({ administrativeDivisionIds: [12], regionalDivisionIds: [20] }),
      );
      expect(extents).toEqual({ excellent: 0, good: 40, fair: 0, poor: 0, very_poor: 0 });
    });

    it('filters by exact street name', async () => {
      const extents = await (
        await repository()
      ).measureBandExtents(NOVEMBER, filter({ street: 'Rua B' }));
      expect(extents).toEqual({ excellent: 0, good: 0, fair: 0, poor: 0, very_poor: 100 });
    });

    it('filters by the street length in the whole city, not in the selected area', async () => {
      const repo = await repository();
      expect(await repo.measureBandExtents(NOVEMBER, filter({ streetLengthMin: 60 }))).toEqual({
        excellent: 0,
        good: 100,
        fair: 0,
        poor: 0,
        very_poor: 100,
      });
      // Rua A tem 100 m na cidade: entra mesmo filtrando so os 60 m dela em Bom Retiro.
      expect(
        await repo.measureBandExtents(
          NOVEMBER,
          filter({ administrativeDivisionIds: [11], streetLengthMin: 100, streetLengthMax: 100 }),
        ),
      ).toEqual({ excellent: 0, good: 60, fair: 0, poor: 0, very_poor: 0 });
    });

    it('answers zero in every band for a month without data', async () => {
      expect(
        await (await repository()).measureBandExtents(ReferenceMonth.parse('2026-09'), NO_FILTER),
      ).toEqual({ excellent: 0, good: 0, fair: 0, poor: 0, very_poor: 0 });
    });

    const piece = (
      segmentId: string,
      street: string,
      administrativeDivision: string,
      regionalDivision: string,
      band: string,
      meters: number,
      streetMeters: number,
    ) => ({
      segmentId,
      osmId: Number(segmentId.split('-')[0]),
      street,
      administrativeDivision,
      regionalDivision,
      band,
      meters,
      streetMeters,
      month: NOVEMBER,
      measuredOn: '2026-11-01',
    });

    it('lists one piece per segment and division pair, in segment order', async () => {
      const pieces = await (await repository()).listSegmentPieces(NOVEMBER, NO_FILTER, 100);
      expect(pieces).toEqual([
        piece('1-1', 'Rua A', 'Bom Retiro', 'Matriz', 'good', 60, 100),
        piece('1-1', 'Rua A', 'Centro', 'Matriz', 'good', 40, 100),
        piece('2-1', 'Rua B', 'Centro', 'Boa Vista', 'very_poor', 100, 100),
        piece('3-1', 'Rua C', 'Bom Retiro', 'Matriz', 'fair', 50, 50),
      ]);
    });

    it('applies the same cut as the band extents', async () => {
      const repo = await repository();
      const cut = filter({ administrativeDivisionIds: [12] });
      const pieces = await repo.listSegmentPieces(NOVEMBER, cut, 100);
      expect(pieces.map(({ segmentId, meters }) => [segmentId, meters])).toEqual([
        ['1-1', 40],
        ['2-1', 100],
      ]);
      const extents = await repo.measureBandExtents(NOVEMBER, cut);
      const sum = pieces.reduce((total, { meters }) => total + meters, 0);
      expect(sum).toBe(Object.values(extents).reduce((total, meters) => total + meters, 0));
    });

    it('stops at the limit', async () => {
      const pieces = await (await repository()).listSegmentPieces(NOVEMBER, NO_FILTER, 2);
      expect(pieces.map(({ segmentId, meters }) => [segmentId, meters])).toEqual([
        ['1-1', 60],
        ['1-1', 40],
      ]);
    });

    const extentRow = (
      month: string,
      administrativeDivision: string,
      regionalDivision: string,
      band: string,
      meters: number,
    ) => [month, administrativeDivision, regionalDivision, band, meters];
    const asRows = (
      extents: Awaited<ReturnType<PavementQualityRepository['listDivisionExtents']>>,
    ) =>
      extents.map((extent) =>
        extentRow(
          extent.month.toString(),
          extent.administrativeDivision ?? '-',
          extent.regionalDivision ?? '-',
          extent.band,
          extent.meters,
        ),
      );

    it('lists the extent of every band per month and division pair, in order', async () => {
      const extents = await (await repository()).listDivisionExtents('all', NO_FILTER, 100);
      expect(asRows(extents)).toEqual([
        extentRow('2026-08', 'Bom Retiro', 'Matriz', 'excellent', 60),
        extentRow('2026-08', 'Centro', 'Matriz', 'excellent', 40),
        extentRow('2026-10', 'Bom Retiro', 'Matriz', 'fair', 50),
        extentRow('2026-10', 'Bom Retiro', 'Matriz', 'poor', 60),
        extentRow('2026-10', 'Centro', 'Matriz', 'poor', 40),
        extentRow('2026-10', 'Centro', 'Boa Vista', 'very_poor', 100),
        extentRow('2026-11', 'Bom Retiro', 'Matriz', 'good', 60),
        extentRow('2026-11', 'Bom Retiro', 'Matriz', 'fair', 50),
        extentRow('2026-11', 'Centro', 'Matriz', 'good', 40),
        extentRow('2026-11', 'Centro', 'Boa Vista', 'very_poor', 100),
      ]);
    });

    it('sums to the band extents of the same month and cut', async () => {
      const repo = await repository();
      const cut = filter({ regionalDivisionIds: [20], streetLengthMin: 60 });
      const extents = await repo.listDivisionExtents([NOVEMBER], cut, 100);
      const bands = await repo.measureBandExtents(NOVEMBER, cut);
      expect(asRows(extents)).toEqual([
        extentRow('2026-11', 'Bom Retiro', 'Matriz', 'good', 60),
        extentRow('2026-11', 'Centro', 'Matriz', 'good', 40),
      ]);
      expect(extents.reduce((sum, { meters }) => sum + meters, 0)).toBe(
        Object.values(bands).reduce((sum, meters) => sum + meters, 0),
      );
    });

    it('stops at the limit', async () => {
      const extents = await (await repository()).listDivisionExtents('all', NO_FILTER, 3);
      expect(extents).toHaveLength(3);
      expect(extents[2]?.month.toString()).toBe('2026-10');
    });

    const transitionRows = (
      transitions: Awaited<ReturnType<PavementQualityRepository['measureStreetTransitions']>>,
    ) =>
      transitions
        .map(({ street, streetMeters, previousBand, band, meters }) =>
          [street, streetMeters, previousBand ?? '-', band, meters].join('|'),
        )
        .sort();

    it('measures each street by its band now and in the previous month', async () => {
      const rows = await (
        await repository()
      ).measureStreetTransitions(NOVEMBER, OCTOBER, NO_FILTER, 100);
      expect(transitionRows(rows)).toEqual([
        'Rua A|100|poor|good|100',
        'Rua B|100|very_poor|very_poor|100',
        'Rua C|50|fair|fair|50',
      ]);
    });

    it('has no previous band without a previous month or a previous measurement', async () => {
      const repo = await repository();
      const alone = await repo.measureStreetTransitions(NOVEMBER, null, NO_FILTER, 100);
      expect(alone.map(({ previousBand }) => previousBand)).toEqual([null, null, null]);
      const august = ReferenceMonth.parse('2026-08');
      expect(
        transitionRows(await repo.measureStreetTransitions(NOVEMBER, august, NO_FILTER, 100)),
      ).toEqual([
        'Rua A|100|excellent|good|100',
        'Rua B|100|-|very_poor|100',
        'Rua C|50|-|fair|50',
      ]);
    });

    it('cuts the street transitions like every other question, up to the limit', async () => {
      const repo = await repository();
      const cut = filter({ administrativeDivisionIds: [11], streetLengthMin: 60 });
      expect(
        transitionRows(await repo.measureStreetTransitions(NOVEMBER, OCTOBER, cut, 100)),
      ).toEqual(['Rua A|100|poor|good|60']);
      expect(await repo.measureStreetTransitions(NOVEMBER, OCTOBER, NO_FILTER, 2)).toHaveLength(2);
    });

    const divisionRows = (
      extents: Awaited<ReturnType<PavementQualityRepository['measureDivisionMonths']>>,
    ) =>
      extents
        .map(({ month, divisionId, band, meters }) =>
          [month.toString(), divisionId ?? '-', band, meters].join('|'),
        )
        .sort();

    it('measures the bands of each division of a system, only in the months asked for', async () => {
      const repo = await repository();
      expect(
        divisionRows(
          await repo.measureDivisionMonths('administrative', [OCTOBER, NOVEMBER], NO_FILTER),
        ),
      ).toEqual([
        '2026-10|11|fair|50',
        '2026-10|11|poor|60',
        '2026-10|12|poor|40',
        '2026-10|12|very_poor|100',
        '2026-11|11|fair|50',
        '2026-11|11|good|60',
        '2026-11|12|good|40',
        '2026-11|12|very_poor|100',
      ]);
      expect(
        divisionRows(
          await repo.measureDivisionMonths(
            'regional',
            [NOVEMBER],
            filter({ administrativeDivisionIds: [12], streetLengthMax: 100 }),
          ),
        ),
      ).toEqual(['2026-11|20|good|40', '2026-11|21|very_poor|100']);
    });
  });
}
