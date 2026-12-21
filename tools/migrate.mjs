/**
 * Aplica migracoes SQL versionadas, em ordem, uma unica vez.
 *
 * O SQL fica em `migrations/NNNN_descricao.sql` e e o mesmo arquivo que um DBA revisa. Nao ha
 * autogeracao nem downgrade: reverter banco em producao por script automatico e mais arriscado que
 * escrever a migracao de correcao a mao.
 *
 * Uso:
 *   pnpm db:migrate            aplica o que falta
 *   pnpm db:migrate --status   mostra o que ja foi aplicado
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import pg from 'pg';

const MIGRATIONS = 'migrations';
const NAME_PATTERN = /^(\d{4})_[a-z0-9_]+\.sql$/;
const CONTROL_TABLE = `
CREATE TABLE IF NOT EXISTS schema_migrations (
    version     TEXT PRIMARY KEY,
    checksum    TEXT NOT NULL,
    applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
)`;
// Trava de sessao: duas replicas subindo ao mesmo tempo nao aplicam a mesma migracao em paralelo.
const LOCK_KEY = 827459100311;

async function discover() {
  let entries;
  try {
    entries = await readdir(MIGRATIONS);
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return [];
    throw error;
  }
  const found = [];
  for (const name of entries.sort()) {
    if (!name.endsWith('.sql')) continue;
    const match = NAME_PATTERN.exec(name);
    if (!match) {
      throw new Error(
        `${name} nao segue o padrao NNNN_descricao.sql, com quatro digitos e letras minusculas. ` +
          'A ordem de aplicacao depende do nome.',
      );
    }
    const body = await readFile(join(MIGRATIONS, name), 'utf8');
    found.push({
      version: match[1],
      name,
      body,
      checksum: createHash('sha256').update(body).digest('hex'),
    });
  }
  const versions = found.map((item) => item.version);
  const duplicated = versions.filter((version, index) => versions.indexOf(version) !== index);
  if (duplicated.length > 0) {
    throw new Error(`Versoes duplicadas em ${MIGRATIONS}/: ${[...new Set(duplicated)].join(', ')}`);
  }
  return found;
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL nao esta definido.');
  process.exit(1);
}

const migrations = await discover();
const client = new pg.Client({ connectionString });
await client.connect();

try {
  await client.query(CONTROL_TABLE);
  const { rows } = await client.query('SELECT version, checksum FROM schema_migrations');
  const applied = new Map(rows.map((row) => [row.version, row.checksum]));

  for (const migration of migrations) {
    const previous = applied.get(migration.version);
    if (previous !== undefined && previous !== migration.checksum) {
      throw new Error(
        `${migration.name} mudou depois de aplicada. Migracao ja aplicada e imutavel: ` +
          'crie uma nova em vez de editar esta.',
      );
    }
  }

  const pending = migrations.filter((migration) => !applied.has(migration.version));

  if (process.argv.includes('--status')) {
    console.log(`Aplicadas: ${String(applied.size)}. Pendentes: ${String(pending.length)}.`);
    for (const migration of pending) {
      console.log(`  pendente ${migration.version} ${migration.name}`);
    }
  } else if (pending.length === 0) {
    console.log('Nenhuma migracao pendente.');
  } else {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    try {
      for (const migration of pending) {
        // Cada migracao roda na propria transacao: uma falha no meio nao deixa metade aplicada e
        // nao impede que as anteriores permanecam.
        await client.query('BEGIN');
        try {
          await client.query(migration.body);
          await client.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', [
            migration.version,
            migration.checksum,
          ]);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
        console.log(`aplicada ${migration.version} ${migration.name}`);
      }
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
    }
  }
} finally {
  await client.end();
}
