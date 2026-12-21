/**
 * Banco pendurado: a unidade cancelada pelo prazo do handler termina no tempo, e nao quando o banco
 * volta. `RUN_POSTGRES_INTEGRATION=1`, contra `DATABASE_URL`. Entre o teste e o banco fica um proxy
 * que congela: a conexao continua aberta e nada responde, como numa rede travada ou num failover.
 */
import type { Logger } from '../../../../src/core/contracts/logger.js';
import { PostgresDatabase } from '../../../../src/infrastructure/persistence/postgres/connection.js';
import { FrozenProxy } from '../../../support/frozen-proxy.js';

const enabled = process.env.RUN_POSTGRES_INTEGRATION === '1';
const logger: Logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const DEADLINE_MS = 1_000;

describe.skipIf(!enabled)('postgres pendurado', () => {
  it('a unidade cancelada pelo prazo termina no tempo e libera a vaga do pool', async () => {
    const url = new URL(process.env.DATABASE_URL ?? '');
    const proxy = await new FrozenProxy(url.hostname, Number(url.port || 5432)).start();
    url.hostname = '127.0.0.1';
    url.port = String(proxy.port);
    const database = new PostgresDatabase({ connectionString: url.toString(), poolMax: 1 }, logger);
    const work = async () => {
      await database.executor().query('SELECT 1');
    };

    try {
      await database.unitOfWork.run(work); // a conexao do pool ja existe quando o banco pendura
      proxy.freeze();
      const started = performance.now();
      // Sem o descarte, a consulta pendurada prendia a unidade e a unica vaga do pool ate o banco
      // voltar: o prazo do worker vencia, mas a conexao continuava presa.
      await expect(
        database.unitOfWork.run(work, { signal: AbortSignal.timeout(DEADLINE_MS) }),
      ).rejects.toThrow();
      expect(performance.now() - started).toBeLessThan(DEADLINE_MS + 2_000);
    } finally {
      await proxy.close();
      await database.close().catch(() => undefined);
    }
  });
});
