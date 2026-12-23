import type { PostgresDatabase } from '../../../../../infrastructure/persistence/postgres/connection.js';
import type { DivisionExtent } from '../../../domain/entities/division-extent.entity.js';
import type { DivisionMonthExtent } from '../../../domain/entities/division-month-extent.entity.js';
import type { Division } from '../../../domain/entities/division.entity.js';
import type { SegmentPiece } from '../../../domain/entities/segment-piece.entity.js';
import type { StreetTransition } from '../../../domain/entities/street-transition.entity.js';
import type { PavementQualityRepository } from '../../../domain/ports/pavement-quality.repository.js';
import {
  emptyBandExtents,
  QUALITY_BANDS,
  type BandExtents,
  type QualityBand,
} from '../../../domain/value-objects/quality-band.vo.js';
import type {
  DivisionSystem,
  QualityFilter,
} from '../../../domain/value-objects/quality-filter.vo.js';
import { ReferenceMonth } from '../../../domain/value-objects/reference-month.vo.js';

/** A coluna da divisao de cada sistema em `pavement_piece`. Constantes: nunca vem da entrada. */
const DIVISION_COLUMN: Readonly<Record<DivisionSystem, string>> = {
  administrative: 'administrative_division_id',
  regional: 'regional_division_id',
};

/** As divisoes pedidas e tudo o que esta dentro delas. */
function descendantsCte(name: string, system: DivisionSystem, parameter: string): string {
  return `${name} AS (
    SELECT d.id FROM pavement_division d
    WHERE d.ibge_code = $1 AND d.system = '${system}' AND d.id = ANY(${parameter}::bigint[])
    UNION
    SELECT d.id FROM pavement_division d JOIN ${name} p ON d.parent_id = p.id
    WHERE d.ibge_code = $1 AND d.system = '${system}'
  )`;
}

/**
 * As pecas do recorte. Parametros, os mesmos em toda consulta: $1 o codigo IBGE, $2 os meses (`null`,
 * todos), $3 e $4 as divisoes, $5 o logradouro, $6 e $7 a extensao do logradouro.
 */
const CUT = `
  WITH RECURSIVE ${descendantsCte('adm', 'administrative', '$3')},
  ${descendantsCte('reg', 'regional', '$4')},
  cut AS (
    SELECT p.* FROM pavement_piece p
    WHERE p.ibge_code = $1
      AND ($2::date[] IS NULL OR p.reference_month = ANY($2::date[]))
      AND (cardinality($3::bigint[]) = 0 OR p.administrative_division_id IN (SELECT id FROM adm))
      AND (cardinality($4::bigint[]) = 0 OR p.regional_division_id IN (SELECT id FROM reg))
      AND ($5::text IS NULL OR p.street = $5::text)
      AND ($6::float8 IS NULL OR p.street_meters >= $6::float8)
      AND ($7::float8 IS NULL OR p.street_meters <= $7::float8)
  )`;

/** O nome das duas divisoes de `c`. Divisao sem nome na origem sai nula. */
const DIVISION_NAMES = `
  LEFT JOIN pavement_division da
    ON da.ibge_code = $1 AND da.system = 'administrative' AND da.id = c.administrative_division_id
  LEFT JOIN pavement_division dr
    ON dr.ibge_code = $1 AND dr.system = 'regional' AND dr.id = c.regional_division_id`;
const NAME_COLUMNS = `NULLIF(da.name, '') AS administrative_name, NULLIF(dr.name, '') AS regional_name`;

const BAND_EXTENTS_SQL = `${CUT}
  SELECT band, SUM(meters) AS meters FROM cut GROUP BY band`;

const SEGMENT_PIECES_SQL = `${CUT}
  SELECT c.osm_id, c.segment_id, c.band, c.street, c.street_meters, c.meters,
         to_char(c.measured_on, 'YYYY-MM-DD') AS measured_on, ${NAME_COLUMNS}
  FROM cut c ${DIVISION_NAMES}
  ORDER BY c.osm_id, c.segment_id, c.administrative_division_id NULLS LAST,
           c.regional_division_id NULLS LAST
  LIMIT $8`;

const DIVISION_EXTENTS_SQL = `${CUT}, totals AS (
    SELECT reference_month, administrative_division_id, regional_division_id, band,
           SUM(meters) AS meters
    FROM cut
    GROUP BY reference_month, administrative_division_id, regional_division_id, band
  )
  SELECT to_char(c.reference_month, 'YYYY-MM') AS month, c.band, c.meters, ${NAME_COLUMNS}
  FROM totals c ${DIVISION_NAMES}
  ORDER BY c.reference_month, c.administrative_division_id NULLS LAST,
           c.regional_division_id NULLS LAST, array_position($8::text[], c.band)
  LIMIT $9`;

/** $8 e o mes anterior (`null`, sem comparacao). A faixa e do segmento: igual em todas as pecas dele. */
const STREET_TRANSITIONS_SQL = `${CUT}, previous AS (
    SELECT DISTINCT osm_id, segment_id, band FROM pavement_piece
    WHERE ibge_code = $1 AND reference_month = $8::date
  )
  SELECT c.street, c.street_meters, c.band, p.band AS previous_band, SUM(c.meters) AS meters
  FROM cut c
  LEFT JOIN previous p ON p.osm_id = c.osm_id AND p.segment_id = c.segment_id
  GROUP BY c.street, c.street_meters, c.band, p.band
  LIMIT $9`;

function divisionMonthsSql(system: DivisionSystem): string {
  const column = DIVISION_COLUMN[system];
  return `${CUT}
  SELECT to_char(reference_month, 'YYYY-MM') AS month, ${column} AS division_id, band,
         SUM(meters) AS meters
  FROM cut
  GROUP BY reference_month, ${column}, band`;
}

interface DivisionRow {
  id: string;
  name: string;
  nickname: string | null;
  level: number;
  level_name: string | null;
  parent_id: string | null;
}

/** Le o resumo mensal da base propria, gravado pelo job `pavement.refresh-summary` (ADR 0005). */
export class PavementQualityRepositoryPostgres implements PavementQualityRepository {
  constructor(
    private readonly database: PostgresDatabase,
    private readonly ibgeCode: string,
  ) {}

  async listReferenceMonths(): Promise<readonly ReferenceMonth[]> {
    const { rows } = await this.database.executor().query<{ month: string }>(
      `SELECT to_char(reference_month, 'YYYY-MM') AS month
       FROM pavement_month
       WHERE ibge_code = $1`,
      [this.ibgeCode],
    );
    return rows.map(({ month }) => ReferenceMonth.parse(month));
  }

  async listDivisionsInUse(system: DivisionSystem): Promise<readonly Division[]> {
    const { rows } = await this.database.executor().query<DivisionRow>(
      `SELECT id, name, nickname, level, level_name, parent_id
       FROM pavement_division
       WHERE ibge_code = $1 AND system = $2`,
      [this.ibgeCode, system],
    );
    return rows.map((row) => ({
      system,
      id: Number(row.id),
      name: row.name,
      nickname: row.nickname,
      level: row.level,
      levelName: row.level_name,
      parentId: row.parent_id === null ? null : Number(row.parent_id),
    }));
  }

  async measureBandExtents(month: ReferenceMonth, filter: QualityFilter): Promise<BandExtents> {
    const { rows } = await this.database
      .executor()
      .query<{ band: QualityBand; meters: number }>(
        BAND_EXTENTS_SQL,
        this.cutParameters([month], filter),
      );
    const extents = emptyBandExtents();
    for (const { band, meters } of rows) extents[band] += meters;
    return extents;
  }

  async listSegmentPieces(
    month: ReferenceMonth,
    filter: QualityFilter,
    limit: number,
  ): Promise<readonly SegmentPiece[]> {
    const { rows } = await this.database.executor().query<{
      osm_id: string;
      segment_id: number;
      band: QualityBand;
      street: string | null;
      street_meters: number;
      meters: number;
      measured_on: string | null;
      administrative_name: string | null;
      regional_name: string | null;
    }>(SEGMENT_PIECES_SQL, [...this.cutParameters([month], filter), limit]);
    return rows.map((row) => ({
      segmentId: `${row.osm_id}-${String(row.segment_id)}`,
      osmId: Number(row.osm_id),
      street: row.street,
      administrativeDivision: row.administrative_name,
      regionalDivision: row.regional_name,
      band: row.band,
      meters: row.meters,
      streetMeters: row.street_meters,
      month,
      measuredOn: row.measured_on,
    }));
  }

  async listDivisionExtents(
    months: readonly ReferenceMonth[] | 'all',
    filter: QualityFilter,
    limit: number,
  ): Promise<readonly DivisionExtent[]> {
    const { rows } = await this.database.executor().query<{
      month: string;
      band: QualityBand;
      meters: number;
      administrative_name: string | null;
      regional_name: string | null;
    }>(DIVISION_EXTENTS_SQL, [...this.cutParameters(months, filter), QUALITY_BANDS, limit]);
    return rows.map((row) => ({
      month: ReferenceMonth.parse(row.month),
      administrativeDivision: row.administrative_name,
      regionalDivision: row.regional_name,
      band: row.band,
      meters: row.meters,
    }));
  }

  async measureStreetTransitions(
    month: ReferenceMonth,
    previous: ReferenceMonth | null,
    filter: QualityFilter,
    limit: number,
  ): Promise<readonly StreetTransition[]> {
    const { rows } = await this.database.executor().query<{
      street: string | null;
      street_meters: number;
      band: QualityBand;
      previous_band: QualityBand | null;
      meters: number;
    }>(STREET_TRANSITIONS_SQL, [...this.cutParameters([month], filter), previous?.firstDay() ?? null, limit]);
    return rows.map((row) => ({
      street: row.street,
      streetMeters: row.street_meters,
      band: row.band,
      previousBand: row.previous_band,
      meters: row.meters,
    }));
  }

  async measureDivisionMonths(
    system: DivisionSystem,
    months: readonly ReferenceMonth[],
    filter: QualityFilter,
  ): Promise<readonly DivisionMonthExtent[]> {
    const { rows } = await this.database.executor().query<{
      month: string;
      division_id: string | null;
      band: QualityBand;
      meters: number;
    }>(divisionMonthsSql(system), this.cutParameters(months, filter));
    return rows.map((row) => ({
      month: ReferenceMonth.parse(row.month),
      divisionId: row.division_id === null ? null : Number(row.division_id),
      band: row.band,
      meters: row.meters,
    }));
  }

  private cutParameters(
    months: readonly ReferenceMonth[] | 'all',
    filter: QualityFilter,
  ): unknown[] {
    return [
      this.ibgeCode,
      months === 'all' ? null : months.map((month) => month.firstDay()),
      filter.administrativeDivisionIds,
      filter.regionalDivisionIds,
      filter.street ?? null,
      filter.streetLengthMin ?? null,
      filter.streetLengthMax ?? null,
    ];
  }
}
