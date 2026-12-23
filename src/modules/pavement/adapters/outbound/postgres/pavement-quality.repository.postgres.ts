import type { PostgresDatabase } from '../../../../../infrastructure/persistence/postgres/connection.js';
import type { DivisionExtent } from '../../../domain/entities/division-extent.entity.js';
import type { DivisionMonthExtent } from '../../../domain/entities/division-month-extent.entity.js';
import type { Division } from '../../../domain/entities/division.entity.js';
import type { SegmentPiece } from '../../../domain/entities/segment-piece.entity.js';
import type { StreetTransition } from '../../../domain/entities/street-transition.entity.js';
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

/**
 * Os trechos de 10 m da cidade ($2) somados por segmento e par de divisoes, uma vez so: juntar os
 * trechos crus com o fato repetiria a soma a cada mes. A extensao do logradouro sai depois por janela,
 * e nao por juncao pelo nome: `IS NOT DISTINCT FROM` nao aceita hash, e com as 10 mil ruas da base
 * real a consulta passava de 55 s. O PARTITION BY tambem agrupa os nomes nulos.
 */
const PIECES_CTE = `pieces AS MATERIALIZED (
    SELECT osm_id, segment_id, id_div_adm, id_div_reg, SUM(length) AS length
    FROM public.segmentos_10m
    WHERE ibge_code = $2
    GROUP BY osm_id, segment_id, id_div_adm, id_div_reg
  )`;

/**
 * Os nomes das divisoes que a cidade usa. As dimensoes sao nacionais (milhares de linhas, sem indice
 * no id): com o filtro de extensao o planejador subestima as linhas e as percorreria uma vez por peca.
 */
const DIVISION_NAMES_CTE = `adm_names AS MATERIALIZED (
    SELECT div_adm_id AS id, div_adm_nome AS name FROM public.dim_div_adm
    WHERE div_adm_id IN (SELECT id_div_adm FROM pieces)
  ), reg_names AS MATERIALIZED (
    SELECT div_reg_id AS id, div_reg_nome AS name FROM public.dim_div_reg
    WHERE div_reg_id IN (SELECT id_div_reg FROM pieces)
  )`;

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
    SELECT f.cor, f.osm_name, s.length, s.id_div_adm, s.id_div_reg${
      filtersStreetLength ? ', SUM(s.length) OVER (PARTITION BY f.osm_name) AS street_length' : ''
    }
    FROM qualidade_pav.fato_rugosidade f
    JOIN public.segmentos_10m s ON s.osm_id = f.osm_id AND s.segment_id = f.segment_id
    WHERE f.ibge_code = $1 AND s.ibge_code = $2 AND f.data_filtro = $3::date
      -- Fora da escala nao entra em numero nenhum, nem na extensao do logradouro (spec, "Faixas").
      AND f.cor BETWEEN 1 AND 5
  )
  SELECT m.cor, SUM(m.length) AS meters
  FROM measured m
  WHERE (cardinality($4::bigint[]) = 0 OR m.id_div_adm IN (SELECT id FROM adm))
    AND (cardinality($5::bigint[]) = 0 OR m.id_div_reg IN (SELECT id FROM reg))
    AND ($6::text IS NULL OR m.osm_name = $6::text)${
      filtersStreetLength
        ? `
    AND ($7::float8 IS NULL OR m.street_length >= $7::float8)
    AND ($8::float8 IS NULL OR m.street_length <= $8::float8)`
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
  ${PIECES_CTE},
  ${DIVISION_NAMES_CTE},
  measured AS (
    SELECT f.osm_id, f.segment_id, f.cor, f.osm_name, f.data_iri, s.length, s.id_div_adm, s.id_div_reg,
           SUM(s.length) OVER (PARTITION BY f.osm_name) AS street_length
    FROM qualidade_pav.fato_rugosidade f
    JOIN pieces s ON s.osm_id = f.osm_id AND s.segment_id = f.segment_id
    WHERE f.ibge_code = $1 AND f.data_filtro = $3::date
      AND f.cor BETWEEN 1 AND 5
  )
  SELECT m.osm_id, m.segment_id, m.cor, m.osm_name, to_char(m.data_iri, 'YYYY-MM-DD') AS measured_on,
         da.name AS administrative_name, dr.name AS regional_name,
         SUM(m.length) AS meters, m.street_length
  FROM measured m
  LEFT JOIN adm_names da ON da.id = m.id_div_adm
  LEFT JOIN reg_names dr ON dr.id = m.id_div_reg
  WHERE (cardinality($4::bigint[]) = 0 OR m.id_div_adm IN (SELECT id FROM adm))
    AND (cardinality($5::bigint[]) = 0 OR m.id_div_reg IN (SELECT id FROM reg))
    AND ($6::text IS NULL OR m.osm_name = $6::text)
    AND ($7::float8 IS NULL OR m.street_length >= $7::float8)
    AND ($8::float8 IS NULL OR m.street_length <= $8::float8)
  GROUP BY m.osm_id, m.segment_id, m.cor, m.osm_name, m.data_iri, m.id_div_adm, m.id_div_reg,
           da.name, dr.name, m.street_length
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
 * parametros como no `SEGMENT_PIECES_SQL`. A extensao do logradouro (RN-10) e calculada por mes, e so
 * quando o filtro a usa: ordenar o historico inteiro por rua custa segundos.
 */
function divisionExtentsSql(filtersStreetLength: boolean): string {
  return `
  WITH RECURSIVE ${descendantsCte('adm', 'administrative', '$4')},
  ${descendantsCte('reg', 'regional', '$5')},
  ${PIECES_CTE},
  ${DIVISION_NAMES_CTE},
  measured AS (
    SELECT f.data_filtro, f.cor, f.osm_name, s.length, s.id_div_adm, s.id_div_reg,
           ${
             filtersStreetLength
               ? 'SUM(s.length) OVER (PARTITION BY f.data_filtro, f.osm_name)'
               : 'NULL::float8'
           } AS street_length
    FROM qualidade_pav.fato_rugosidade f
    JOIN pieces s ON s.osm_id = f.osm_id AND s.segment_id = f.segment_id
    WHERE f.ibge_code = $1
      AND ($3::date[] IS NULL OR f.data_filtro = ANY($3::date[]))
      AND f.cor BETWEEN 1 AND 5
  ),
  totals AS MATERIALIZED (
    SELECT m.data_filtro, m.id_div_adm, m.id_div_reg, m.cor, SUM(m.length) AS meters
    FROM measured m
    WHERE (cardinality($4::bigint[]) = 0 OR m.id_div_adm IN (SELECT id FROM adm))
      AND (cardinality($5::bigint[]) = 0 OR m.id_div_reg IN (SELECT id FROM reg))
      AND ($6::text IS NULL OR m.osm_name = $6::text)
      AND ($7::float8 IS NULL OR m.street_length >= $7::float8)
      AND ($8::float8 IS NULL OR m.street_length <= $8::float8)
    GROUP BY m.data_filtro, m.id_div_adm, m.id_div_reg, m.cor
  )
  SELECT to_char(m.data_filtro, 'YYYY-MM') AS month, m.cor,
         da.name AS administrative_name, dr.name AS regional_name, m.meters
  FROM totals m
  LEFT JOIN adm_names da ON da.id = m.id_div_adm
  LEFT JOIN reg_names dr ON dr.id = m.id_div_reg
  ORDER BY m.data_filtro, m.id_div_adm NULLS LAST, m.id_div_reg NULLS LAST, m.cor
  LIMIT $9`;
}

interface DivisionExtentRow {
  month: string;
  cor: number;
  administrative_name: string | null;
  regional_name: string | null;
  meters: string | number;
}

/**
 * A extensao por logradouro, faixa do mes e faixa do mes anterior. Mesmos parametros do
 * `SEGMENT_PIECES_SQL`, com $9 o primeiro dia do mes anterior (`null`, sem comparacao) e $10 o limite.
 * O agrupamento fica no banco: a cidade inteira volta em milhares de linhas, nao em segmentos.
 */
const STREET_TRANSITIONS_SQL = `
  WITH RECURSIVE ${descendantsCte('adm', 'administrative', '$4')},
  ${descendantsCte('reg', 'regional', '$5')},
  ${PIECES_CTE},
  previous AS MATERIALIZED (
    SELECT osm_id, segment_id, cor
    FROM qualidade_pav.fato_rugosidade
    WHERE ibge_code = $1 AND data_filtro = $9::date AND cor BETWEEN 1 AND 5
  ),
  measured AS (
    SELECT f.osm_id, f.segment_id, f.cor, f.osm_name, s.length, s.id_div_adm, s.id_div_reg,
           SUM(s.length) OVER (PARTITION BY f.osm_name) AS street_length
    FROM qualidade_pav.fato_rugosidade f
    JOIN pieces s ON s.osm_id = f.osm_id AND s.segment_id = f.segment_id
    WHERE f.ibge_code = $1 AND f.data_filtro = $3::date
      AND f.cor BETWEEN 1 AND 5
  )
  SELECT m.osm_name, m.street_length, m.cor, p.cor AS previous_cor, SUM(m.length) AS meters
  FROM measured m
  LEFT JOIN previous p ON p.osm_id = m.osm_id AND p.segment_id = m.segment_id
  WHERE (cardinality($4::bigint[]) = 0 OR m.id_div_adm IN (SELECT id FROM adm))
    AND (cardinality($5::bigint[]) = 0 OR m.id_div_reg IN (SELECT id FROM reg))
    AND ($6::text IS NULL OR m.osm_name = $6::text)
    AND ($7::float8 IS NULL OR m.street_length >= $7::float8)
    AND ($8::float8 IS NULL OR m.street_length <= $8::float8)
  GROUP BY m.osm_name, m.street_length, m.cor, p.cor
  LIMIT $10`;

interface StreetTransitionRow {
  osm_name: string | null;
  street_length: string | number;
  cor: number;
  previous_cor: number | null;
  meters: string | number;
}

/**
 * A extensao de cada faixa por mes ($3) e divisao de um sistema. Agrupa pelo id: subir para a ancestral
 * do nivel pedido e regra do dominio. A extensao do logradouro so e calculada quando o filtro a usa.
 */
function divisionMonthsSql(system: DivisionSystem, filtersStreetLength: boolean): string {
  const column = DIVISION_SOURCES[system].segment;
  return `
  WITH RECURSIVE ${descendantsCte('adm', 'administrative', '$4')},
  ${descendantsCte('reg', 'regional', '$5')},
  ${PIECES_CTE},
  measured AS (
    SELECT f.data_filtro, f.cor, f.osm_name, s.length, s.id_div_adm, s.id_div_reg,
           ${
             filtersStreetLength
               ? 'SUM(s.length) OVER (PARTITION BY f.data_filtro, f.osm_name)'
               : 'NULL::float8'
           } AS street_length
    FROM qualidade_pav.fato_rugosidade f
    JOIN pieces s ON s.osm_id = f.osm_id AND s.segment_id = f.segment_id
    WHERE f.ibge_code = $1 AND f.data_filtro = ANY($3::date[])
      AND f.cor BETWEEN 1 AND 5
  )
  SELECT to_char(m.data_filtro, 'YYYY-MM') AS month, m.${column} AS division_id, m.cor,
         SUM(m.length) AS meters
  FROM measured m
  WHERE (cardinality($4::bigint[]) = 0 OR m.id_div_adm IN (SELECT id FROM adm))
    AND (cardinality($5::bigint[]) = 0 OR m.id_div_reg IN (SELECT id FROM reg))
    AND ($6::text IS NULL OR m.osm_name = $6::text)
    AND ($7::float8 IS NULL OR m.street_length >= $7::float8)
    AND ($8::float8 IS NULL OR m.street_length <= $8::float8)
  GROUP BY m.data_filtro, m.${column}, m.cor`;
}

interface DivisionMonthRow {
  month: string;
  division_id: string | number | null;
  cor: number;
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
    const filtersStreetLength =
      filter.streetLengthMin !== undefined || filter.streetLengthMax !== undefined;
    const { rows } = await this.database
      .executor()
      .query<DivisionExtentRow>(divisionExtentsSql(filtersStreetLength), [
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

  async measureStreetTransitions(
    month: ReferenceMonth,
    previous: ReferenceMonth | null,
    filter: QualityFilter,
    limit: number,
  ): Promise<readonly StreetTransition[]> {
    const { rows } = await this.database
      .executor()
      .query<StreetTransitionRow>(STREET_TRANSITIONS_SQL, [
        this.ibgeCode,
        this.ibgeCode,
        month.firstDay(),
        filter.administrativeDivisionIds,
        filter.regionalDivisionIds,
        filter.street ?? null,
        filter.streetLengthMin ?? null,
        filter.streetLengthMax ?? null,
        previous?.firstDay() ?? null,
        limit,
      ]);
    return rows.flatMap((row) => {
      const band = BAND_BY_COR[row.cor];
      if (band === undefined) return [];
      return [
        {
          street: row.osm_name,
          streetMeters: Number(row.street_length),
          band,
          previousBand: row.previous_cor === null ? null : (BAND_BY_COR[row.previous_cor] ?? null),
          meters: Number(row.meters),
        },
      ];
    });
  }

  async measureDivisionMonths(
    system: DivisionSystem,
    months: readonly ReferenceMonth[],
    filter: QualityFilter,
  ): Promise<readonly DivisionMonthExtent[]> {
    const filtersStreetLength =
      filter.streetLengthMin !== undefined || filter.streetLengthMax !== undefined;
    const { rows } = await this.database
      .executor()
      .query<DivisionMonthRow>(divisionMonthsSql(system, filtersStreetLength), [
        this.ibgeCode,
        this.ibgeCode,
        months.map((month) => month.firstDay()),
        filter.administrativeDivisionIds,
        filter.regionalDivisionIds,
        filter.street ?? null,
        filter.streetLengthMin ?? null,
        filter.streetLengthMax ?? null,
      ]);
    return rows.flatMap((row) => {
      const band = BAND_BY_COR[row.cor];
      if (band === undefined) return [];
      return [
        {
          month: ReferenceMonth.parse(row.month),
          divisionId: row.division_id === null ? null : Number(row.division_id),
          band,
          meters: Number(row.meters),
        },
      ];
    });
  }
}
