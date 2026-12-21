import { PavementQualityRepositoryMemory } from '../../../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { describePavementPanelController } from '../../../../../../src/modules/pavement/adapters/inbound/http/describe-pavement-panel/describe-pavement-panel.controller.js';
import { listDivisionsController } from '../../../../../../src/modules/pavement/adapters/inbound/http/list-divisions/list-divisions.controller.js';
import { summarizeQualityController } from '../../../../../../src/modules/pavement/adapters/inbound/http/summarize-quality/summarize-quality.controller.js';
import { summarizeQualityQuery } from '../../../../../../src/modules/pavement/adapters/inbound/http/summarize-quality/summarize-quality.dto.js';
import { DescribePavementPanelUseCase } from '../../../../../../src/modules/pavement/application/describe-pavement-panel.usecase.js';
import { ListDivisionsUseCase } from '../../../../../../src/modules/pavement/application/list-divisions.usecase.js';
import { SummarizeQualityUseCase } from '../../../../../../src/modules/pavement/application/summarize-quality.usecase.js';
import { fixtureMemoryData } from '../../../pavement-fixture.js';

const repository = new PavementQualityRepositoryMemory(fixtureMemoryData());
const clock = { now: () => new Date('2026-12-21T12:00:00-03:00') };
const request = <Query>(query: Query) => ({
  params: undefined,
  query,
  body: undefined,
  headers: undefined,
  requestId: 'request-1',
});

describe('pavement.summarize-quality', () => {
  const route = summarizeQualityController({
    summarizeQuality: new SummarizeQualityUseCase(repository, clock),
  });

  it('parses repeated and comma separated division ids', () => {
    expect(
      summarizeQualityQuery.parse({ administrative_division_id: ['11', '12,13'] })
        .administrative_division_id,
    ).toEqual([11, 12, 13]);
    expect(summarizeQualityQuery.parse({}).regional_division_id).toEqual([]);
    expect(summarizeQualityQuery.safeParse({ administrative_division_id: 'abc' }).success).toBe(
      false,
    );
    expect(summarizeQualityQuery.safeParse({ month: '2026-13' }).success).toBe(false);
    expect(summarizeQualityQuery.safeParse({ unknown: '1' }).success).toBe(false);
  });

  it('answers snake_case, rounded as RN-12 asks', async () => {
    const query = summarizeQualityQuery.parse({
      administrative_division_id: '11',
      month: '2026-11',
    });
    const response = await route.handle(request(query));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      month: '2026-11',
      previous_month: '2026-10',
      evaluated: { meters: 110, change_pct: 0 },
      bands: [
        { band: 'excellent', meters: 0, share_pct: 0 },
        { band: 'good', meters: 60, share_pct: 54.5 },
        { band: 'fair', meters: 50, share_pct: 45.5 },
        { band: 'poor', meters: 0, share_pct: 0 },
        { band: 'very_poor', meters: 0, share_pct: 0 },
      ],
      groups: {
        positive: { meters: 60, share_pct: 54.5, share_pct_change_pp: 54.5 },
        fair: { meters: 50, share_pct: 45.5, share_pct_change_pp: 0 },
        critical: { meters: 0, share_pct: 0, share_pct_change_pp: -54.5 },
      },
    });
  });

  it('passes street filters through', async () => {
    const query = summarizeQualityQuery.parse({
      street: 'Rua A',
      street_length_min: '50',
      street_length_max: '150',
    });
    const response = await route.handle(request(query));
    expect(response.body).toMatchObject({ evaluated: { meters: 100 } });
  });
});

describe('pavement.describe-pavement-panel', () => {
  it('describes the panel in snake_case', async () => {
    const route = describePavementPanelController({
      describePavementPanel: new DescribePavementPanelUseCase(repository, clock),
    });
    const response = await route.handle(request({}));
    expect(response.body).toMatchObject({
      reference_months: ['2026-11', '2026-10', '2026-08'],
      default_month: '2026-11',
      datasets: { fleet_time: false, detections: false, resurfacing: false, road_class: false },
    });
  });
});

describe('pavement.list-divisions', () => {
  it('lists the divisions of the requested system with their parent', async () => {
    const route = listDivisionsController({ listDivisions: new ListDivisionsUseCase(repository) });
    const response = await route.handle(request({ system: 'administrative' as const }));
    expect(response.body).toEqual({
      system: 'administrative',
      items: [
        {
          id: 10,
          name: 'Cidade',
          nickname: null,
          level: 1,
          level_name: 'Município',
          parent_id: null,
        },
        {
          id: 11,
          name: 'Bom Retiro',
          nickname: null,
          level: 2,
          level_name: 'Bairro',
          parent_id: 10,
        },
        { id: 12, name: 'Centro', nickname: null, level: 2, level_name: 'Bairro', parent_id: 10 },
      ],
    });
  });
});
