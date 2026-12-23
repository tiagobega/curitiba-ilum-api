import { MemoryLock } from '../../../../../../src/infrastructure/memory/memory-lock.js';
import { refreshSummaryController } from '../../../../../../src/modules/pavement/adapters/inbound/http/refresh-summary/refresh-summary.controller.js';
import { PavementSourceRepositoryMemory } from '../../../../../../src/modules/pavement/adapters/outbound/memory/pavement-source.repository.memory.js';
import { PavementSummaryRepositoryMemory } from '../../../../../../src/modules/pavement/adapters/outbound/memory/pavement-summary.repository.memory.js';
import {
  PavementQualityRepositoryMemory,
  type MemoryPavementData,
} from '../../../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { listAlertsQuery } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-alerts/list-alerts.dto.js';
import { listBandChangesQuery } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-band-changes/list-band-changes.dto.js';
import { listDivisionChangesQuery } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-division-changes/list-division-changes.dto.js';
import { listStreetsQuery } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-streets/list-streets.dto.js';
import { listAlertsController } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-alerts/list-alerts.controller.js';
import { listBandChangesController } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-band-changes/list-band-changes.controller.js';
import { listDivisionChangesController } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-division-changes/list-division-changes.controller.js';
import { listStreetsController } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-streets/list-streets.controller.js';
import { createPavement } from '../../../../../../src/modules/pavement/pavement.module.js';
import { fixtureMemoryData } from '../../../pavement-fixture.js';

const usecasesOf = (data: MemoryPavementData) =>
  createPavement({
    pavementQualityRepository: new PavementQualityRepositoryMemory(data),
    pavementSourceRepository: new PavementSourceRepositoryMemory(data),
    pavementSummaryRepository: new PavementSummaryRepositoryMemory(),
    unitOfWork: { run: (work) => work() },
    lock: new MemoryLock(),
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    clock: { now: () => new Date('2026-12-21T12:00:00-03:00') },
    maxSegmentPieces: 100,
  }).usecases;
const usecases = usecasesOf(fixtureMemoryData());
const request = <Query>(query: Query) => ({
  params: undefined,
  query,
  body: undefined,
  headers: undefined,
  requestId: 'request-1',
});

describe('pavement.list-streets', () => {
  it('answers one row per street whose bands add up to its total', async () => {
    const query = listStreetsQuery.parse({ search: 'rua b', top: '1' });
    expect((await listStreetsController(usecases).handle(request(query))).body).toEqual({
      data: [
        {
          month: '2026-11',
          critical_rank: 1,
          street: 'Rua B',
          street_meters: 100,
          critical_share_pct: 100,
          extension_meters: 100,
          extension_excellent_meters: 0,
          extension_good_meters: 0,
          extension_fair_meters: 0,
          extension_poor_meters: 0,
          extension_very_poor_meters: 100,
          extension_critical_meters: 100,
        },
      ],
    });
    const all = await listStreetsController(usecases).handle(request(listStreetsQuery.parse({})));
    expect(all.body).toMatchObject({ data: [{}, {}, {}] });
  });

  it('refuses a position below 1', () => {
    expect(listStreetsQuery.safeParse({ top: '0' }).success).toBe(false);
  });
});

describe('pavement.list-division-changes', () => {
  it('answers one row per division, rounded as RN-12 asks', async () => {
    const query = listDivisionChangesQuery.parse({ system: 'administrative', level: '2' });
    const { body } = await listDivisionChangesController(usecases).handle(request(query));
    expect(body).toMatchObject({ month: '2026-11', previous_month: '2026-10' });
    expect((body as { data: unknown[] }).data[0]).toEqual({
      division: 'Bom Retiro',
      level: 2,
      level_name: 'Bairro',
      parent_division: 'Cidade',
      extension_meters: 110,
      extension_critical_meters: 0,
      critical_share_pct: 0,
      previous_critical_share_pct: 54.5,
      change_pp: -54.5,
      assessment: 'improved',
    });
  });

  it('answers a null previous month when there is none, and needs a system', async () => {
    const query = listDivisionChangesQuery.parse({ system: 'regional', month: '2026-10' });
    const { body } = await listDivisionChangesController(usecases).handle(request(query));
    expect(body).toMatchObject({ previous_month: null, data: [{ change_pp: null }, {}] });
    expect(listDivisionChangesQuery.safeParse({}).success).toBe(false);
  });
});

describe('pavement.list-band-changes', () => {
  it('answers the totals and one row per street and transition', async () => {
    const query = listBandChangesQuery.parse({});
    expect((await listBandChangesController(usecases).handle(request(query))).body).toEqual({
      month: '2026-11',
      previous_month: '2026-10',
      comparable_meters: 250,
      worsened_meters: 0,
      worsened_share_pct: 0,
      improved_meters: 100,
      improved_share_pct: 40,
      data: [
        {
          direction: 'improved',
          street: 'Rua A',
          from_band: 'poor',
          from_label: 'Ruim',
          from_color: '#e5917f',
          to_band: 'good',
          to_label: 'Bom',
          to_color: '#8fcf8a',
          extension_meters: 100,
        },
      ],
    });
    const october = listBandChangesQuery.parse({ month: '2026-10' });
    expect((await listBandChangesController(usecases).handle(request(october))).body).toMatchObject(
      {
        previous_month: null,
        comparable_meters: null,
        worsened_meters: null,
        worsened_share_pct: null,
        improved_meters: null,
        data: [],
      },
    );
  });
});

describe('pavement.list-alerts', () => {
  it('answers both kinds of alert with text ready for the screen', async () => {
    const rising = usecasesOf({
      divisions: fixtureMemoryData().divisions,
      segments: ['2026-08', '2026-09', '2026-10', '2026-11'].flatMap((month, index) =>
        Array.from({ length: 20 }, (_, segment) => ({
          osmId: 7,
          segmentId: segment,
          month,
          band: segment <= index ? ('poor' as const) : ('excellent' as const),
          street: 'Rua Nova',
          stretches: [{ length: 100, administrativeDivisionId: 12, regionalDivisionId: 20 }],
        })),
      ),
    });
    const query = listAlertsQuery.parse({});
    expect(query.division_system).toBe('regional');
    expect((await listAlertsController(rising).handle(request(query))).body).toEqual({
      data: [
        {
          month: '2026-11',
          alert_type: 'sharp_worsening',
          alert_label: 'Piora brusca',
          street: 'Rua Nova',
          division: null,
          value: 100,
          unit: 'm',
          detail: 'Ótimo → Ruim (100 m)',
          threshold: 'Qualquer extensão que caiu 2 faixas ou mais',
        },
        {
          month: '2026-11',
          alert_type: 'division_continuous_worsening',
          alert_label: 'Região em piora contínua',
          street: null,
          division: 'Matriz',
          value: 15,
          unit: 'p.p.',
          detail: '5,0% → 10,0% → 15,0% → 20,0%',
          threshold: '3 meses seguidos de alta, com pelo menos 1.000 m avaliados em cada mês',
        },
      ],
    });
    const byLevel = listAlertsQuery.parse({ division_system: 'administrative', division_level: 1 });
    expect((await listAlertsController(usecases).handle(request(byLevel))).body).toEqual({
      data: [],
    });
  });
});

describe('pavement.refresh-summary', () => {
  it('answers what came in and, asked again, that nothing changed', async () => {
    const route = refreshSummaryController(usecasesOf(fixtureMemoryData()));
    expect(await route.handle(request(undefined))).toEqual({
      status: 200,
      body: {
        loaded_months: ['2026-11', '2026-10', '2026-08'],
        empty_months: [],
        unchanged_months: 0,
      },
    });
    expect((await route.handle(request(undefined))).body).toEqual({
      loaded_months: [],
      empty_months: [],
      unchanged_months: 3,
    });
  });
});
