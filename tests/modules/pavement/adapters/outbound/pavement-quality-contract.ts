import type { PavementQualityRepository } from '../../../../../src/modules/pavement/domain/ports/pavement-quality.repository.js';
import {
  NO_FILTER,
  type QualityFilter,
} from '../../../../../src/modules/pavement/domain/value-objects/quality-filter.vo.js';
import { ReferenceMonth } from '../../../../../src/modules/pavement/domain/value-objects/reference-month.vo.js';

const NOVEMBER = ReferenceMonth.parse('2026-11');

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
  });
}
