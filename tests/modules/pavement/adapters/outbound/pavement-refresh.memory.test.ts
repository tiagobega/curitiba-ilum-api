import { PavementSourceRepositoryMemory } from '../../../../../src/modules/pavement/adapters/outbound/memory/pavement-source.repository.memory.js';
import { PavementSummaryRepositoryMemory } from '../../../../../src/modules/pavement/adapters/outbound/memory/pavement-summary.repository.memory.js';
import { fixtureMemoryData } from '../../pavement-fixture.js';
import { describePavementRefreshContract } from './pavement-refresh-contract.js';

describePavementRefreshContract('memory', () =>
  Promise.resolve({
    source: new PavementSourceRepositoryMemory(fixtureMemoryData()),
    summary: new PavementSummaryRepositoryMemory(),
  }),
);
