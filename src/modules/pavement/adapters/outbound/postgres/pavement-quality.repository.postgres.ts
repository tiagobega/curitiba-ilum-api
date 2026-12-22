import type { PostgresDatabase } from '../../../../../infrastructure/persistence/postgres/connection.js';
import type { DivisionExtent } from '../../../domain/entities/division-extent.entity.js';
import type { Division } from '../../../domain/entities/division.entity.js';
import type { SegmentPiece } from '../../../domain/entities/segment-piece.entity.js';
import type { PavementQualityRepository } from '../../../domain/ports/pavement-quality.repository.js';
import {
  emptyBandExtents,
  type BandExtents,
  type QualityBand,
} from '../../../domain/value-objects/quality-band.vo.js';
import type {
  DivisionSystem,
  QualityFilter,
} from '../../../domain/value-objects/quality-filter.vo.js';
import { ReferenceMonth } from '../../../domain/value-objects/reference-month.vo.js';

/**
 * A escala de `cor` na origem, conferida em `cor_texto`: 1 = Otimo ... 5 = Pessimo. O dicionario de
 * dados diz o contrario; a compatibilizacao com o dominio mora so aqui (spec, "Faixas").
 */
const BAND_BY_COR: Readonly<Record<number, QualityBand>> = {
  1: 'excellent',
  2: 'good',
  3: 'fair',
  4: 'poor',
  5: 'very_poor',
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

const REFERENCE_MONTHS_SQL = `
  SELECT DISTINCT to_char(f.data_filtro, 'YYYY-MM') AS month
  FROM qualidade_pav.fato_rugosidade f
  WHERE f.ibge_code = $1`;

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

function descendantsCte(name: string, system: DivisionSystem, parameter: string): string {
  const d = DIVISION_SOURCES[system];
  return `${name} AS (
    SELECT d.${d.id} AS id FROM ${d.table} d WHERE d.${d.id} = ANY(${parameter}::bigint[])
    UNION
    SELECT d.${d.id} FROM ${d.table} d JOIN ${name} p ON d.${d.parent} = p.id
  )`;
}

/**
 * Parametros: $1 e $2 o codigo IBGE (um para cada tabela: os tipos da coluna diferem na origem), $3 o
 * primeiro dia do mes, $4 e $5 as divisoes, $6 o logradouro, $7 e $8 a extensao do logradouro.
 * A juncao usa (osm_id, segment_id), e nao a expressao concatenada do dicionario (ADR 0001).
 */
function bandExtentsSql(filtersStreetLength: boolean): string {
  return `
  WITH RECURSIVE ${descendantsCte('adm', 'administrative', '$4')},
  ${descendantsCte('reg', 'regional', '$5')},
  measured AS (
    SELECT f.cor, f.osm_name, s.length, s.id_div_adm, s.id_div_reg
    FROM qualidade_pav.fato_rugosidade f
    JOIN public.segmentos_10m s ON s.osm_id = f.osm_id AND s.segment_id = f.segment_id
    WHERE f.ibge_code = $1 AND s.ibge_code = $2 AND f.data_filtro = $3::date
      -- Fora da escala nao entra em numero nenhum, nem na extensao do logradouro (spec, "Faixas").
      AND f.cor BETWEEN 1 AND 5
  )${
    filtersStreetLength
      ? `,
  streets AS (
    SELECT osm_name, SUM(length) AS street_length FROM measured GROUP BY osm_name
  )`
      : ''
  }
  SELECT m.cor, SUM(m.length) AS meters
  FROM measured m${
    filtersStreetLength ? ' JOIN streets st ON st.osm_name IS NOT DISTINCT FROM m.osm_name' : ''
  }
  WHERE (cardinality($4::bigint[]) = 0 OR m.id_div_adm IN (SELECT id FROM adm))
    AND (cardinality($5::bigint[]) = 0 OR m.id_div_reg IN (SELECT id FROM reg))
    AND ($6::text IS NULL OR m.osm_name = $6::text)${
      filtersStreetLength
        ? `
    AND ($7::float8 IS NULL OR st.street_length >= $7::float8)
    AND ($8::float8 IS NULL OR st.street_length <= $8::float8)`
        : ''
    }
  GROUP BY m.cor`;
}

/**
 * As pecas de segmento do mes: os trechos de 10 m agrupados por segmento e pelo par de divisoes. Mesmos
 * parametros do `bandExtentsSql` com a extensao do logradouro sempre calculada (ela sai na linha), e
 * $9 o limite de linhas.
 */
const SEGMENT_PIECES_SQL = `
  WITH RECURSIVE ${descendantsCte('adm', 'administrative', '$4')},
  ${descendantsCte('reg', 'regional', '$5')},
  measured AS (
    SELECT f.osm_id, f.segment_id, f.cor, f.osm_name, f.data_iri, s.length, s.id_div_adm, s.id_div_reg
    FROM qualidade_pav.fato_rugosidade f
    JOIN public.segmentos_10m s ON s.osm_id = f.osm_id AND s.segment_id = f.segment_id
    WHERE f.ibge_code = $1 AND s.ibge_code = $2 AND f.data_filtro = $3::date
      AND f.cor BETWEEN 1 AND 5
  ),
  streets AS (
    SELECT osm_name, SUM(length) AS street_length FROM measured GROUP BY osm_name
  )
  SELECT m.osm_id, m.segment_id, m.cor, m.osm_name, to_char(m.data_iri, 'YYYY-MM-DD') AS measured_on,
         da.div_adm_nome AS administrative_name, dr.div_reg_nome AS regional_name,
         SUM(m.length) AS meters, st.street_length
  FROM measured m
  JOIN streets st ON st.osm_name IS NOT DISTINCT FROM m.osm_name
  LEFT JOIN public.dim_div_adm da ON da.div_adm_id = m.id_div_adm
  LEFT JOIN public.dim_div_reg dr ON dr.div_reg_id = m.id_div_reg
  WHERE (cardinality($4::bigint[]) = 0 OR m.id_div_adm IN (SELECT id FROM adm))
    AND (cardinality($5::bigint[]) = 0 OR m.id_div_reg IN (SELECT id FROM reg))
    AND ($6::text IS NULL OR m.osm_name = $6::text)
    AND ($7::float8 IS NULL OR st.street_length >= $7::float8)
    AND ($8::float8 IS NULL OR st.street_length <= $8::float8)
  GROUP BY m.osm_id, m.segment_id, m.cor, m.osm_name, m.data_iri, m.id_div_adm, m.id_div_reg,
           da.div_adm_nome, dr.div_reg_nome, st.street_length
  ORDER BY m.osm_id, m.segment_id, m.id_div_adm NULLS LAST, m.id_div_reg NULLS LAST
  LIMIT $9`;

interface SegmentPieceRow {
  osm_id: string | number;
  segment_id: string | number;
  cor: number;
  osm_name: string | null;
  measured_on: string | null;
  administrative_name: string | null;
  regional_name: string | null;
  meters: string | number;
  street_length: string | number;
}

/**
 * A extensao de cada faixa por mes e par de divisoes. $3 sao os meses (`null`, todos); os demais
 * parametros como no `SEGMENT_PIECES_SQL`. A extensao do logradouro (RN-10) e calculada por mes.
 */
const DIVISION_EXTENTS_SQL = `
  WITH RECURSIVE ${descendantsCte('adm', 'administrative', '$4')},
  ${descendantsCte('reg', 'regional', '$5')},
  measured AS (
    SELECT f.data_filtro, f.cor, f.osm_name, s.length, s.id_div_adm, s.id_div_reg
    FROM qualidade_pav.fato_rugosidade f
    JOIN public.segmentos_10m s ON s.osm_id = f.osm_id AND s.segment_id = f.segment_id
    WHERE f.ibge_code = $1 AND s.ibge_code = $2
      AND ($3::date[] IS NULL OR f.data_filtro = ANY($3::date[]))
      AND f.cor BETWEEN 1 AND 5
  ),
  streets AS (
    SELECT data_filtro, osm_name, SUM(length) AS street_length
    FROM measured GROUP BY data_filtro, osm_name
  )
  SELECT to_char(m.data_filtro, 'YYYY-MM') AS month, m.cor,
         da.div_adm_nome AS administrative_name, dr.div_reg_nome AS regional_name,
         SUM(m.length) AS meters
  FROM measured m
  JOIN streets st ON st.data_filtro = m.data_filtro AND st.osm_name IS NOT DISTINCT FROM m.osm_name
  LEFT JOIN public.dim_div_adm da ON da.div_adm_id = m.id_div_adm
  LEFT JOIN public.dim_div_reg dr ON dr.div_reg_id = m.id_div_reg
  WHERE (cardinality($4::bigint[]) = 0 OR m.id_div_adm IN (SELECT id FROM adm))
    AND (cardinality($5::bigint[]) = 0 OR m.id_div_reg IN (SELECT id FROM reg))
    AND ($6::text IS NULL OR m.osm_name = $6::text)
    AND ($7::float8 IS NULL OR st.street_length >= $7::float8)
    AND ($8::float8 IS NULL OR st.street_length <= $8::float8)
  GROUP BY m.data_filtro, m.id_div_adm, m.id_div_reg, m.cor, da.div_adm_nome, dr.div_reg_nome
  ORDER BY m.data_filtro, m.id_div_adm NULLS LAST, m.id_div_reg NULLS LAST, m.cor
  LIMIT $9`;

interface DivisionExtentRow {
  month: string;
  cor: number;
  administrative_name: string | null;
  regional_name: string | null;
  meters: string | number;
}

interface DivisionRow {
  id: string | number;
  name: string | null;
  nickname: string | null;
  level: string | number | null;
  level_name: string | null;
  parent_id: string | number | null;
}

/** Le a base de qualidade do pavimento de uma cidade, sem escrever nela (ADR 0001). */
export class PavementQualityRepositoryPostgres implements PavementQualityRepository {
  constructor(
    private readonly database: PostgresDatabase,
    private readonly ibgeCode: string,
  ) {}

  async listReferenceMonths(): Promise<readonly ReferenceMonth[]> {
    const { rows } = await this.database
      .executor()
      .query<{ month: string }>(REFERENCE_MONTHS_SQL, [this.ibgeCode]);
    return rows.map((row) => ReferenceMonth.parse(row.month));
  }

  async listDivisionsInUse(system: DivisionSystem): Promise<readonly Division[]> {
    const { rows } = await this.database
      .executor()
      .query<DivisionRow>(divisionsInUseSql(system), [this.ibgeCode]);
    return rows.map((row) => ({
      system,
      id: Number(row.id),
      name: row.name ?? '',
      nickname: row.nickname,
      level: row.level === null ? 0 : Number(row.level),
      levelName: row.level_name,
      parentId: row.parent_id === null ? null : Number(row.parent_id),
    }));
  }

  async measureBandExtents(month: ReferenceMonth, filter: QualityFilter): Promise<BandExtents> {
    const filtersStreetLength =
      filter.streetLengthMin !== undefined || filter.streetLengthMax !== undefined;
    const { rows } = await this.database
      .executor()
      .query<{ cor: number | null; meters: string | number | null }>(
        bandExtentsSql(filtersStreetLength),
        [
          this.ibgeCode,
          this.ibgeCode,
          month.firstDay(),
          filter.administrativeDivisionIds,
          filter.regionalDivisionIds,
          filter.street ?? null,
          ...(filtersStreetLength
            ? [filter.streetLengthMin ?? null, filter.streetLengthMax ?? null]
            : []),
        ],
      );
    const extents = emptyBandExtents();
    for (const row of rows) {
      const band = row.cor === null ? undefined : BAND_BY_COR[row.cor];
      // `cor` fora de 1-5 nao entra em numero nenhum (spec, "Faixas").
      if (band !== undefined) extents[band] += Number(row.meters ?? 0);
    }
    return extents;
  }

  async listSegmentPieces(
    month: ReferenceMonth,
    filter: QualityFilter,
    limit: number,
  ): Promise<readonly SegmentPiece[]> {
    const { rows } = await this.database
      .executor()
      .query<SegmentPieceRow>(SEGMENT_PIECES_SQL, [
        this.ibgeCode,
        this.ibgeCode,
        month.firstDay(),
        filter.administrativeDivisionIds,
        filter.regionalDivisionIds,
        filter.street ?? null,
        filter.streetLengthMin ?? null,
        filter.streetLengthMax ?? null,
        limit,
      ]);
    return rows.flatMap((row) => {
      const band = BAND_BY_COR[row.cor];
      if (band === undefined) return [];
      return [
        {
          segmentId: `${String(row.osm_id)}-${String(row.segment_id)}`,
          osmId: Number(row.osm_id),
          street: row.osm_name,
          administrativeDivision: row.administrative_name,
          regionalDivision: row.regional_name,
          band,
          meters: Number(row.meters),
          streetMeters: Number(row.street_length),
          month,
          measuredOn: row.measured_on,
        },
      ];
    });
  }

  async listDivisionExtents(
    months: readonly ReferenceMonth[] | 'all',
    filter: QualityFilter,
    limit: number,
  ): Promise<readonly DivisionExtent[]> {
    const { rows } = await this.database
      .executor()
      .query<DivisionExtentRow>(DIVISION_EXTENTS_SQL, [
        this.ibgeCode,
        this.ibgeCode,
        months === 'all' ? null : months.map((month) => month.firstDay()),
        filter.administrativeDivisionIds,
        filter.regionalDivisionIds,
        filter.street ?? null,
        filter.streetLengthMin ?? null,
        filter.streetLengthMax ?? null,
        limit,
      ]);
    return rows.flatMap((row) => {
      const band = BAND_BY_COR[row.cor];
      if (band === undefined) return [];
      return [
        {
          month: ReferenceMonth.parse(row.month),
          administrativeDivision: row.administrative_name,
          regionalDivision: row.regional_name,
          band,
          meters: Number(row.meters),
        },
      ];
    });
  }
}
