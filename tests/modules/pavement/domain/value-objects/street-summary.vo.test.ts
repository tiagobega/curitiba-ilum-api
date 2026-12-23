import type { QualityBand } from '../../../../../src/modules/pavement/domain/value-objects/quality-band.vo.js';
import {
  matchesStreetSearch,
  summarizeStreets,
} from '../../../../../src/modules/pavement/domain/value-objects/street-summary.vo.js';

const row = (street: string | null, streetMeters: number, band: QualityBand, meters: number) => ({
  street,
  streetMeters,
  previousBand: null,
  band,
  meters,
});

describe('summarizeStreets', () => {
  it('ranks by critical share, then by the longest street, and leaves unnamed segments out', () => {
    const streets = summarizeStreets([
      row(null, 900, 'very_poor', 900),
      row('Half', 200, 'good', 100),
      row('Half', 200, 'poor', 100),
      row('Short', 100, 'poor', 100),
      row('Long', 500, 'very_poor', 500),
      row('Fine', 800, 'excellent', 800),
    ]);
    expect(
      streets.map(({ street, criticalPct, criticalRank }) => [street, criticalPct, criticalRank]),
    ).toEqual([
      ['Long', 100, 1],
      ['Short', 100, 2],
      ['Half', 50, 3],
      ['Fine', 0, 4],
      [null, 100, null],
    ]);
    expect(streets[2]?.extents).toMatchObject({ good: 100, poor: 100 });
  });
});

describe('matchesStreetSearch', () => {
  it('finds part of the name, ignoring case and accents', () => {
    expect(matchesStreetSearch('Av. Mal. Floriano Peixoto', 'floriano')).toBe(true);
    expect(matchesStreetSearch('Rua Giácomo Gabardo', 'GIACOMO')).toBe(true);
    expect(matchesStreetSearch('Rua Giácomo Gabardo', 'floriano')).toBe(false);
    expect(matchesStreetSearch(null, 'rua')).toBe(false);
  });
});
