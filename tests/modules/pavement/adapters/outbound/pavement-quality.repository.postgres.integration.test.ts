import type { Logger } from '../../../../../src/core/contracts/logger.js';
import { PostgresDatabase } from '../../../../../src/infrastructure/persistence/postgres/connection.js';
import { PavementQualityRepositoryPostgres } from '../../../../../src/modules/pavement/adapters/outbound/postgres/pavement-quality.repository.postgres.js';
import { QUALITY_BAND_LABELS } from '../../../../../src/modules/pavement/domain/value-objects/quality-band.vo.js';
import { FIXTURE_DIVISIONS, FIXTURE_SEGMENTS } from '../../pavement-fixture.js';
import { describePavementQualityContract } from './pavement-quality-contract.js';

/**
 * Roda contra um Postgres descartavel (`docker compose up -d postgres`), NUNCA contra a base de
 * origem: o teste cria as tabelas da origem, com os tipos do dicionario, e as preenche.
 */
const enabled = process.env.RUN_POSTGRES_INTEGRATION === '1';
const CITY = '4106902';
const OTHER_CITY = '3550308';
const logger: Logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const COR = { excellent: 1, good: 2, fair: 3, poor: 4, very_poor: 5 } as const;

const SCHEMA = `
  DROP SCHEMA IF EXISTS qualidade_pav CASCADE;
  DROP TABLE IF EXISTS public.segmentos_10m, public.dim_div_adm, public.dim_div_reg;
  CREATE SCHEMA qualidade_pav;
  CREATE TABLE qualidade_pav.fato_rugosidade (
    pk serial PRIMARY KEY, ibge_code bigint, osm_id bigint, segment_id integer,
    data_filtro date, data_iri date, cor smallint, cor_texto text, osm_name text,
    extensao double precision
  );
  CREATE TABLE public.segmentos_10m (
    id serial PRIMARY KEY, ibge_code text, osm_id bigint, segment_id integer,
    trecho_10m_id integer, osm_name text, length double precision,
    id_div_adm integer, id_div_reg integer
  );
  CREATE TABLE public.dim_div_adm (
    div_adm_id integer PRIMARY KEY, div_adm_level integer, div_adm_group text, div_adm_nome text,
    div_adm_nickname text, parent_adm_div_id integer
  );
  CREATE TABLE public.dim_div_reg (
    div_reg_id integer PRIMARY KEY, div_reg_level integer, div_reg_group text, div_reg_nome text,
    div_reg_nickname text, parent_reg_div_id integer
  );`;

let database: PostgresDatabase | undefined;

async function seed(db: PostgresDatabase): Promise<void> {
  const sql = db.standalone();
  await sql.query(SCHEMA);
  for (const d of FIXTURE_DIVISIONS) {
    const table = d.system === 'administrative' ? 'dim_div_adm' : 'dim_div_reg';
    const p = d.system === 'administrative' ? 'div_adm' : 'div_reg';
    const parent = d.system === 'administrative' ? 'parent_adm_div_id' : 'parent_reg_div_id';
    await sql.query(
      `INSERT INTO public.${table} (${p}_id, ${p}_level, ${p}_group, ${p}_nome, ${p}_nickname, ${parent})
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [d.id, d.level, d.levelName, d.name, d.nickname, d.parentId],
    );
  }
  for (const segment of FIXTURE_SEGMENTS) {
    for (const [index, stretch] of segment.stretches.entries()) {
      await sql.query(
        `INSERT INTO public.segmentos_10m
           (ibge_code, osm_id, segment_id, trecho_10m_id, osm_name, length, id_div_adm, id_div_reg)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          CITY,
          segment.osmId,
          segment.segmentId,
          index + 1,
          segment.street,
          stretch.length,
          stretch.administrativeDivisionId,
          stretch.regionalDivisionId,
        ],
      );
    }
    for (const [month, band] of Object.entries(segment.bands)) {
      await sql.query(
        `INSERT INTO qualidade_pav.fato_rugosidade
           (ibge_code, osm_id, segment_id, data_filtro, data_iri, cor, cor_texto, osm_name, extensao)
         VALUES ($1, $2, $3, $4, $4, $5, $6, $7, 100)`,
        [
          CITY,
          segment.osmId,
          segment.segmentId,
          `${month}-01`,
          COR[band],
          QUALITY_BAND_LABELS[band],
          segment.street,
        ],
      );
    }
  }
  // Outra cidade com o mesmo osm_id, e uma linha com `cor` fora da escala: nenhuma das duas entra.
  await sql.query(
    `INSERT INTO qualidade_pav.fato_rugosidade
       (ibge_code, osm_id, segment_id, data_filtro, data_iri, cor, cor_texto, osm_name, extensao)
     VALUES ($1, 1, 1, '2026-07-01', '2026-07-01', 1, 'Ótimo', 'Rua A', 100),
            ($2, 3, 1, '2026-11-01', '2026-11-01', 9, NULL, 'Rua C', 100)`,
    [OTHER_CITY, CITY],
  );
  await sql.query(
    `INSERT INTO public.segmentos_10m
       (ibge_code, osm_id, segment_id, trecho_10m_id, osm_name, length, id_div_adm, id_div_reg)
     VALUES ($1, 1, 1, 1, 'Rua A', 10, 99, 21)`,
    [OTHER_CITY],
  );
}

async function repository(): Promise<PavementQualityRepositoryPostgres> {
  if (database === undefined) {
    database = new PostgresDatabase(
      { connectionString: process.env.DATABASE_URL ?? '', poolMax: 4 },
      logger,
    );
    await seed(database);
  }
  return new PavementQualityRepositoryPostgres(database, CITY);
}

afterAll(async () => {
  await database?.close();
});

describePavementQualityContract('postgres', repository, { skip: !enabled });
