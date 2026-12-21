import { readFile } from 'node:fs/promises';
import type { Logger } from '../../../../src/core/contracts/logger.js';
import { PostgresDatabase } from '../../../../src/infrastructure/persistence/postgres/connection.js';
import {
  PostgresIdempotencyStore,
  PostgresLock,
  PostgresOutboxStore,
} from '../../../../src/infrastructure/persistence/postgres/platform-stores.js';
import { describePlatformContract } from '../../../support/platform-contract.js';

const enabled = process.env.RUN_POSTGRES_INTEGRATION === '1';
const logger: Logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
let database: PostgresDatabase | undefined;

async function platform() {
  if (database === undefined) {
    database = new PostgresDatabase(
      { connectionString: process.env.DATABASE_URL ?? '', poolMax: 4 },
      logger,
    );
    // A migracao da plataforma e idempotente (IF NOT EXISTS): aplicar de novo nao muda nada.
    await database.standalone().query(await readFile('migrations/0000_platform.sql', 'utf8'));
  }
  return {
    unitOfWork: database.unitOfWork,
    outbox: new PostgresOutboxStore(database),
    idempotency: new PostgresIdempotencyStore(database),
    lock: new PostgresLock(database),
  };
}

afterAll(async () => {
  await database?.close();
});

describePlatformContract('postgres', platform, { skip: !enabled });
