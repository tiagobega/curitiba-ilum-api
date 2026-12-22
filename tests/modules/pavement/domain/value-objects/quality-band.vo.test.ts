import {
  QUALITY_BANDS,
  QUALITY_GROUP_LABELS,
  QUALITY_GROUPS,
  qualityGroupOf,
} from '../../../../../src/modules/pavement/domain/value-objects/quality-band.vo.js';

describe('qualityGroupOf', () => {
  it('puts every band in the group RN-03 defines', () => {
    expect(QUALITY_BANDS.map((band) => [band, qualityGroupOf(band)])).toEqual([
      ['excellent', 'positive'],
      ['good', 'positive'],
      ['fair', 'fair'],
      ['poor', 'critical'],
      ['very_poor', 'critical'],
    ]);
  });

  it('agrees with the group lists and names them for the panel', () => {
    for (const band of QUALITY_BANDS) {
      expect(QUALITY_GROUPS[qualityGroupOf(band)]).toContain(band);
    }
    expect(Object.values(QUALITY_GROUP_LABELS)).toEqual([
      'Ótimo + Bom',
      'Regular',
      'Ruim + Péssimo',
    ]);
  });
});
