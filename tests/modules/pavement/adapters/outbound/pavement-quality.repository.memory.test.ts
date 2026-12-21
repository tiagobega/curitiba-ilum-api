import { PavementQualityRepositoryMemory } from '../../../../../src/modules/pavement/adapters/outbound/memory/pavement-quality.repository.memory.js';
import { fixtureMemoryData } from '../../pavement-fixture.js';
import { describePavementQualityContract } from './pavement-quality-contract.js';

describePavementQualityContract('memory', () =>
  Promise.resolve(new PavementQualityRepositoryMemory(fixtureMemoryData())),
);
