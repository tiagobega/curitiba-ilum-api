import type {
  MemoryPavementData,
  MemoryStretch,
} from '../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import type { Division } from '../../../src/modules/pavement/domain/entities/division.entity.js';
import type { QualityBand } from '../../../src/modules/pavement/domain/value-objects/quality-band.vo.js';

/**
 * Uma cidade pequena, a mesma para a memoria e para o Postgres (suite de contrato).
 *
 *   administrativa: 10 Cidade > 11 Bom Retiro, 12 Centro (99 Sem uso nao tem trecho)
 *   regional:       20 Matriz, 21 Boa Vista
 *
 *   Rua A (osm 1/1): 6 trechos em Bom Retiro/Matriz e 4 em Centro/Matriz = 100 m
 *   Rua B (osm 2/1): 10 trechos em Centro/Boa Vista = 100 m
 *   Rua C (osm 3/1): 5 trechos em Bom Retiro/Matriz = 50 m
 */
export interface FixtureSegment {
  readonly osmId: number;
  readonly segmentId: number;
  readonly street: string;
  readonly stretches: readonly MemoryStretch[];
  readonly bands: Readonly<Record<string, QualityBand>>;
}

function stretches(count: number, administrative: number, regional: number): MemoryStretch[] {
  return Array.from({ length: count }, () => ({
    length: 10,
    administrativeDivisionId: administrative,
    regionalDivisionId: regional,
  }));
}

export const FIXTURE_SEGMENTS: readonly FixtureSegment[] = [
  {
    osmId: 1,
    segmentId: 1,
    street: 'Rua A',
    stretches: [...stretches(6, 11, 20), ...stretches(4, 12, 20)],
    bands: { '2026-08': 'excellent', '2026-10': 'poor', '2026-11': 'good' },
  },
  {
    osmId: 2,
    segmentId: 1,
    street: 'Rua B',
    stretches: stretches(10, 12, 21),
    bands: { '2026-10': 'very_poor', '2026-11': 'very_poor' },
  },
  {
    osmId: 3,
    segmentId: 1,
    street: 'Rua C',
    stretches: stretches(5, 11, 20),
    bands: { '2026-10': 'fair', '2026-11': 'fair' },
  },
];

const division = (
  system: Division['system'],
  id: number,
  name: string,
  level: number,
  levelName: string,
  parentId: number | null,
): Division => ({ system, id, name, nickname: null, level, levelName, parentId });

export const FIXTURE_DIVISIONS: readonly Division[] = [
  division('administrative', 10, 'Cidade', 1, 'Município', null),
  division('administrative', 11, 'Bom Retiro', 2, 'Bairro', 10),
  division('administrative', 12, 'Centro', 2, 'Bairro', 10),
  division('administrative', 99, 'Sem uso', 2, 'Bairro', 10),
  division('regional', 20, 'Matriz', 1, 'Regional', null),
  division('regional', 21, 'Boa Vista', 1, 'Regional', null),
];

export function fixtureMemoryData(): MemoryPavementData {
  return {
    divisions: FIXTURE_DIVISIONS,
    segments: FIXTURE_SEGMENTS.flatMap((segment) =>
      Object.entries(segment.bands).map(([month, band]) => ({
        osmId: segment.osmId,
        segmentId: segment.segmentId,
        month,
        band,
        street: segment.street,
        stretches: segment.stretches,
      })),
    ),
  };
}
