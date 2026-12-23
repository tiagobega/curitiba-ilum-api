import { PavementQualityRepositoryMemory } from '../../../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { listBandSharesController } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-band-shares/list-band-shares.controller.js';
import { listBandSharesQuery } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-band-shares/list-band-shares.dto.js';
import { listDivisionsController } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-divisions/list-divisions.controller.js';
import { listQualityIndicatorsController } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-quality-indicators/list-quality-indicators.controller.js';
import { listQualityIndicatorsQuery } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-quality-indicators/list-quality-indicators.dto.js';
import { listReferenceMonthsController } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-reference-months/list-reference-months.controller.js';
import { listSegmentPiecesController } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-segment-pieces/list-segment-pieces.controller.js';
import { listSegmentPiecesQuery } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-segment-pieces/list-segment-pieces.dto.js';
import { ListSegmentPiecesUseCase } from '../../../../../../src/modules/pavement/application/list-segment-pieces.usecase.js';
import { listDivisionExtentsController } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-division-extents/list-division-extents.controller.js';
import { listDivisionExtentsQuery } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-division-extents/list-division-extents.dto.js';
import { ListDivisionExtentsUseCase } from '../../../../../../src/modules/pavement/application/list-division-extents.usecase.js';
import { ListDivisionsUseCase } from '../../../../../../src/modules/pavement/application/list-divisions.usecase.js';
import { ListReferenceMonthsUseCase } from '../../../../../../src/modules/pavement/application/list-reference-months.usecase.js';
import { SummarizeQualityUseCase } from '../../../../../../src/modules/pavement/application/summarize-quality.usecase.js';
import { fixtureMemoryData } from '../../../pavement-fixture.js';

const repository = new PavementQualityRepositoryMemory(fixtureMemoryData());
const clock = { now: () => new Date('2026-12-21T12:00:00-03:00') };
const summarizeQuality = new SummarizeQualityUseCase(repository, clock);
const request = <Query>(query: Query) => ({
  params: undefined,
  query,
  body: undefined,
  headers: undefined,
  requestId: 'request-1',
});

describe('pavement.list-reference-months', () => {
  it('answers one row per month, newest first, flagging the default one', async () => {
    const route = listReferenceMonthsController({
      listReferenceMonths: new ListReferenceMonthsUseCase(repository, clock),
    });
    expect((await route.handle(request({}))).body).toEqual({
      default_month: '2026-11',
      data: [
        { month: '2026-11', first_day: '2026-11-01', is_default: true },
        { month: '2026-10', first_day: '2026-10-01', is_default: false },
        { month: '2026-08', first_day: '2026-08-01', is_default: false },
      ],
    });
  });
});

describe('pavement.list-divisions', () => {
  it('answers one row per division, with the parent name for cascades', async () => {
    const route = listDivisionsController({ listDivisions: new ListDivisionsUseCase(repository) });
    const response = await route.handle(request({ system: 'administrative' as const }));
    expect(response.body).toEqual({
      system: 'administrative',
      data: [
        {
          name: 'Cidade',
          nickname: null,
          level: 1,
          level_name: 'Município',
          parent_name: null,
          id: 10,
          parent_id: null,
        },
        {
          name: 'Bom Retiro',
          nickname: null,
          level: 2,
          level_name: 'Bairro',
          parent_name: 'Cidade',
          id: 11,
          parent_id: 10,
        },
        {
          name: 'Centro',
          nickname: null,
          level: 2,
          level_name: 'Bairro',
          parent_name: 'Cidade',
          id: 12,
          parent_id: 10,
        },
      ],
    });
  });
});

describe('pavement.list-band-shares', () => {
  const route = listBandSharesController({ summarizeQuality });

  it('refuses unknown or malformed parameters', () => {
    expect(listBandSharesQuery.safeParse({ month: '2026-13' }).success).toBe(false);
    expect(listBandSharesQuery.safeParse({ administrative_division_id: '11' }).success).toBe(false);
    expect(listBandSharesQuery.safeParse({ street_length_min: '-1' }).success).toBe(false);
  });

  it('answers one row per band, rounded as RN-12 asks', async () => {
    const query = listBandSharesQuery.parse({
      administrative_division: 'Bom Retiro',
      month: '2026-11',
    });
    expect((await route.handle(request(query))).body).toEqual({
      month: '2026-11',
      previous_month: '2026-10',
      data: [
        {
          band: 'excellent',
          label: 'Ótimo',
          rank: 1,
          color: '#3a7d4c',
          meters: 0,
          share_pct: 0,
          share_pct_change_pp: 0,
        },
        {
          band: 'good',
          label: 'Bom',
          rank: 2,
          color: '#8fcf8a',
          meters: 60,
          share_pct: 54.5,
          share_pct_change_pp: 54.5,
        },
        {
          band: 'fair',
          label: 'Regular',
          rank: 3,
          color: '#ecd25e',
          meters: 50,
          share_pct: 45.5,
          share_pct_change_pp: 0,
        },
        {
          band: 'poor',
          label: 'Ruim',
          rank: 4,
          color: '#e5917f',
          meters: 0,
          share_pct: 0,
          share_pct_change_pp: -54.5,
        },
        {
          band: 'very_poor',
          label: 'Péssimo',
          rank: 5,
          color: '#a3302e',
          meters: 0,
          share_pct: 0,
          share_pct_change_pp: 0,
        },
      ],
    });
  });

  it('passes street filters through', async () => {
    const query = listBandSharesQuery.parse({
      street: 'Rua A',
      street_length_min: '50',
      street_length_max: '150',
    });
    const body = (await route.handle(request(query))).body as {
      data: { meters: number }[];
    };
    expect(body.data.reduce((sum, row) => sum + row.meters, 0)).toBe(100);
  });
});

describe('pavement.list-quality-indicators', () => {
  it('answers one row per summary card', async () => {
    const route = listQualityIndicatorsController({ summarizeQuality });
    const query = listQualityIndicatorsQuery.parse({ month: '2026-11' });
    expect((await route.handle(request(query))).body).toEqual({
      month: '2026-11',
      previous_month: '2026-10',
      data: [
        {
          indicator: 'evaluated_meters',
          label: 'Metros avaliados',
          value: 250,
          unit: 'm',
          meters: 250,
          change: 0,
          change_unit: '%',
          assessment: 'neutral',
        },
        {
          indicator: 'positive_share',
          label: 'Ótimo + Bom',
          value: 40,
          unit: '%',
          meters: 100,
          change: 40,
          change_unit: 'p.p.',
          assessment: 'improved',
        },
        {
          indicator: 'fair_share',
          label: 'Regular',
          value: 20,
          unit: '%',
          meters: 50,
          change: 0,
          change_unit: 'p.p.',
          assessment: 'neutral',
        },
        {
          indicator: 'critical_share',
          label: 'Ruim + Péssimo',
          value: 40,
          unit: '%',
          meters: 100,
          change: -40,
          change_unit: 'p.p.',
          assessment: 'improved',
        },
      ],
    });
  });
});

describe('pavement.list-segment-pieces', () => {
  it('answers one row per segment piece, ready to be summed and filtered', async () => {
    const route = listSegmentPiecesController({
      listSegmentPieces: new ListSegmentPiecesUseCase(repository, clock, 100),
    });
    const query = listSegmentPiecesQuery.parse({ street: 'Rua A' });
    expect((await route.handle(request(query))).body).toEqual({
      data: [
        {
          segment_id: '1-1',
          osm_id: 1,
          street: 'Rua A',
          street_meters: 100,
          administrative_division: 'Bom Retiro',
          regional_division: 'Matriz',
          band: 'good',
          label: 'Bom',
          rank: 2,
          color: '#8fcf8a',
          quality_group: 'Ótimo + Bom',
          extension_meters: 60,
          month: '2026-11',
          measured_on: '2026-11-01',
          repeated: false,
        },
        {
          segment_id: '1-1',
          osm_id: 1,
          street: 'Rua A',
          street_meters: 100,
          administrative_division: 'Centro',
          regional_division: 'Matriz',
          band: 'good',
          label: 'Bom',
          rank: 2,
          color: '#8fcf8a',
          quality_group: 'Ótimo + Bom',
          extension_meters: 40,
          month: '2026-11',
          measured_on: '2026-11-01',
          repeated: false,
        },
      ],
    });
  });
});

describe('pavement.list-division-extents', () => {
  it('answers one row per month, division pair and band', async () => {
    const route = listDivisionExtentsController({
      listDivisionExtents: new ListDivisionExtentsUseCase(repository, clock, 100),
    });
    const query = listDivisionExtentsQuery.parse({ regional_division: 'Boa Vista' });
    expect((await route.handle(request(query))).body).toEqual({
      data: [
        {
          month: '2026-10',
          month_start: '2026-10-01',
          administrative_division: 'Centro',
          regional_division: 'Boa Vista',
          band: 'very_poor',
          label: 'Péssimo',
          rank: 5,
          color: '#a3302e',
          quality_group: 'Ruim + Péssimo',
          extension_meters: 100,
        },
        {
          month: '2026-11',
          month_start: '2026-11-01',
          administrative_division: 'Centro',
          regional_division: 'Boa Vista',
          band: 'very_poor',
          label: 'Péssimo',
          rank: 5,
          color: '#a3302e',
          quality_group: 'Ruim + Péssimo',
          extension_meters: 100,
        },
      ],
    });
  });
});
