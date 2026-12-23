import type { QueryResultRow } from 'pg';
import { DependencyUnavailableError } from '../../../../../core/errors/application-error.js';
import type { PostgresDatabase } from '../../../../../infrastructure/persistence/postgres/connection.js';
import type { Division } from '../../../domain/entities/division.entity.js';
import type { SummaryPiece } from '../../../domain/entities/summary-piece.entity.js';
import type { PavementSourceRepository } from '../../../domain/ports/pavement-source.repository.js';
import type { MonthVersion } from '../../../domain/value-objects/month-version.vo.js';
import type { QualityBand } from '../../../domain/value-objects/quality-band.vo.js';
import type { DivisionSystem } from '../../../domain/value-objects/quality-filter.vo.js';
import { ReferenceMonth } from '../../../domain/value-objects/reference-month.vo.js';

/**
 * A escala de `cor` na origem, como o dicionario de dados define: 1 = pior ... 5 = melhor. A
 * compatibilizacao com o dominio mora so aqui (spec, "Faixas").
 */
const BAND_BY_COR: Readonly<Record<number, QualityBand>> = {
  1: 'very_poor',
  2: 'poor',
  3: 'fair',
  4: 'good',
  5: 'excellent',
};

/** Tabela e colunas de cada sistema de divisao. Constantes: nunca vem da entrada. */
const DIVISION_SOURCES: Readonly<
  Record<
    DivisionSystem,
    { table: string; id: string; prefix: string; parent: string; segment: string }
  >
> = {
  administrative: {
    table: 'public.dim_div_adm',
    id: 'div_adm_id',
    prefix: 'div_adm',
    parent: 'parent_adm_div_id',
    segment: 'id_div_adm',
  },
  regional: {
    table: 'public.dim_div_reg',
    id: 'div_reg_id',
    prefix: 'div_reg',
    parent: 'parent_reg_div_id',
    segment: 'id_div_reg',
  },
};

/**
 * Contagem e soma de hashes: nao depende da ordem das linhas. A malha entra na impressao de todos os
 * meses, porque a extensao e a divisao de cada segmento vem dela. $1 e $2 sao o codigo IBGE, um para
 * cada tabela: os tipos da coluna diferem na origem.
 */
const MONTH_VERSIONS_SQL = `
  WITH network AS (
    SELECT COUNT(*) || '.' || COALESCE(SUM(hashtextextended(
             concat(osm_id, '|', segment_id, '|', length, '|', id_div_adm, '|', id_div_reg), 0)::numeric), 0)
           AS version
    FROM public.segmentos_10m
    WHERE ibge_code = $2
  )
  SELECT to_char(f.data_filtro, 'YYYY-MM') AS month,
         COUNT(*) || '.' || SUM(hashtextextended(
           concat(f.data_filtro, '|', f.osm_id, '|', f.segment_id, '|', f.cor, '|', f.data_iri, '|', f.osm_name), 0)::numeric)
           || '/' || (SELECT version FROM network) AS fingerprint
  FROM qualidade_pav.fato_rugosidade f
  WHERE f.ibge_code = $1
  GROUP BY 1`;

function divisionsInUseSql(system: DivisionSystem): string {
  const d = DIVISION_SOURCES[system];
  const columns = `d.${d.id} AS id, d.${d.prefix}_nome AS name, d.${d.prefix}_nickname AS nickname,
      d.${d.prefix}_level AS level, d.${d.prefix}_group AS level_name, d.${d.parent} AS parent_id`;
  return `
  WITH RECURSIVE used AS (
    SELECT DISTINCT s.${d.segment} AS id
    FROM public.segmentos_10m s
    WHERE s.ibge_code = $1 AND s.${d.segment} IS NOT NULL
  ), tree AS (
    SELECT ${columns} FROM ${d.table} d JOIN used u ON d.${d.id} = u.id
    UNION
    SELECT ${columns} FROM ${d.table} d JOIN tree t ON d.${d.id} = t.parent_id
  )
  SELECT id, name, nickname, level, level_name, parent_id FROM tree`;
}

interface DivisionRow {
  id: string | number;
  name: string | null;
  nickname: string | null;
  level: string | number | null;
  level_name: string | null;
  parent_id: string | number | null;
}

/**
 * Os trechos de 10 m somados por segmento e par de divisoes (RN-09). A extensao do logradouro sai por
 * janela, e nao por juncao pelo nome: `IS NOT DISTINCT FROM` nao aceita hash, e com as 10 mil ruas da
 * base real a consulta passava de 55 s. A juncao usa (osm_id, segment_id), e nao a expressao
 * concatenada do dicionario, que impede o uso de indice (ADR 0001). $3 e o primeiro dia do mes.
 */
const MONTH_PIECES_SQL = `
  WITH pieces AS MATERIALIZED (
    SELECT osm_id, segment_id, id_div_adm, id_div_reg, SUM(length) AS length
    FROM public.segmentos_10m
    WHERE ibge_code = $2
    GROUP BY osm_id, segment_id, id_div_adm, id_div_reg
  )
  SELECT f.osm_id, f.segment_id, s.id_div_adm, s.id_div_reg, f.cor, f.osm_name AS street,
         SUM(s.length) OVER (PARTITION BY f.osm_name) AS street_meters, s.length AS meters,
         to_char(f.data_iri, 'YYYY-MM-DD') AS measured_on
  FROM qualidade_pav.fato_rugosidade f
  JOIN pieces s ON s.osm_id = f.osm_id AND s.segment_id = f.segment_id
  WHERE f.ibge_code = $1 AND f.data_filtro = $3::date
    -- Fora da escala nao entra em numero nenhum, nem na extensao do logradouro (spec, "Faixas").
    AND f.cor BETWEEN 1 AND 5`;

interface PieceRow {
  osm_id: string | number;
  segment_id: string | number;
  id_div_adm: string | number | null;
  id_div_reg: string | number | null;
  cor: number;
  street: string | null;
  street_meters: string | number;
  meters: string | number | null;
  measured_on: string | null;
}

const EVALUATED_METERS_SQL = `
  SELECT COALESCE(SUM(s.length), 0) AS meters
  FROM public.segmentos_10m s
  JOIN qualidade_pav.fato_rugosidade f ON f.osm_id = s.osm_id AND f.segment_id = s.segment_id
  WHERE f.ibge_code = $1 AND s.ibge_code = $2 AND f.data_filtro = $3::date AND f.cor BETWEEN 1 AND 5`;

const nullableNumber = (value: string | number | null) => (value === null ? null : Number(value));

/**
 * Le a base de origem. Recebe a conexao por funcao porque so a atualizacao a usa: a API sobe sem ela.
 */
export class PavementSourceRepositoryPostgres implements PavementSourceRepository {
  constructor(
    private readonly database: () => PostgresDatabase,
    private readonly ibgeCode: string,
  ) {}

  async listMonthVersions(): Promise<readonly MonthVersion[]> {
    const { rows } = await this.query<{ month: string; fingerprint: string }>(MONTH_VERSIONS_SQL, [
      this.ibgeCode,
      this.ibgeCode,
    ]);
    return rows.map(({ month, fingerprint }) => ({
      month: ReferenceMonth.parse(month),
      fingerprint,
    }));
  }

  async listDivisionsInUse(system: DivisionSystem): Promise<readonly Division[]> {
    const { rows } = await this.query<DivisionRow>(divisionsInUseSql(system), [this.ibgeCode]);
    return rows.map((row) => ({
      system,
      id: Number(row.id),
      name: row.name ?? '',
      nickname: row.nickname,
      level: row.level === null ? 0 : Number(row.level),
      levelName: row.level_name,
      parentId: nullableNumber(row.parent_id),
    }));
  }

  async readMonthPieces(month: ReferenceMonth): Promise<readonly SummaryPiece[]> {
    const { rows } = await this.query<PieceRow>(MONTH_PIECES_SQL, [
      this.ibgeCode,
      this.ibgeCode,
      month.firstDay(),
    ]);
    return rows.flatMap((row) => {
      const band = BAND_BY_COR[row.cor];
      if (band === undefined) return [];
      return [
        {
          osmId: Number(row.osm_id),
          segmentId: Number(row.segment_id),
          administrativeDivisionId: nullableNumber(row.id_div_adm),
          regionalDivisionId: nullableNumber(row.id_div_reg),
          band,
          street: row.street,
          streetMeters: Number(row.street_meters),
          meters: Number(row.meters ?? 0),
          measuredOn: row.measured_on,
        },
      ];
    });
  }

  async measureEvaluatedMeters(month: ReferenceMonth): Promise<number> {
    const { rows } = await this.query<{ meters: string | number }>(EVALUATED_METERS_SQL, [
      this.ibgeCode,
      this.ibgeCode,
      month.firstDay(),
    ]);
    return Number(rows[0]?.meters ?? 0);
  }

  /** Falha aqui e da base do outro time: vira indisponibilidade, e o resumo gravado continua valendo. */
  private async query<Row extends QueryResultRow>(sql: string, values: unknown[]) {
    try {
      return await this.database().executor().query<Row>(sql, values);
    } catch (error) {
      if (error instanceof DependencyUnavailableError) throw error;
      throw new DependencyUnavailableError('The pavement source database did not answer.', {
        cause: error,
      });
    }
  }
}
