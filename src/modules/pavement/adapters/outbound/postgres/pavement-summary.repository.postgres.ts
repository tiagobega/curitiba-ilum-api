import type { PostgresDatabase } from '../../../../../infrastructure/persistence/postgres/connection.js';
import type { Division } from '../../../domain/entities/division.entity.js';
import type { SummaryPiece } from '../../../domain/entities/summary-piece.entity.js';
import type { PavementSummaryRepository } from '../../../domain/ports/pavement-summary.repository.js';
import type { MonthVersion } from '../../../domain/value-objects/month-version.vo.js';
import { ReferenceMonth } from '../../../domain/value-objects/reference-month.vo.js';

/** Linhas por INSERT: uma lista por coluna, para nao passar do limite de parametros do Postgres. */
const BATCH_SIZE = 10_000;

const LOADED_MONTHS_SQL = `
  SELECT to_char(reference_month, 'YYYY-MM') AS month, source_fingerprint AS fingerprint
  FROM pavement_month
  WHERE ibge_code = $1`;

const REGISTER_DIVISIONS_SQL = `
  INSERT INTO pavement_division (ibge_code, system, id, name, nickname, level, level_name, parent_id)
  SELECT $1, d.*
  FROM unnest($2::text[], $3::bigint[], $4::text[], $5::text[], $6::int[], $7::text[], $8::bigint[]) AS d
  ON CONFLICT (ibge_code, system, id) DO UPDATE
  SET name = EXCLUDED.name, nickname = EXCLUDED.nickname, level = EXCLUDED.level,
      level_name = EXCLUDED.level_name, parent_id = EXCLUDED.parent_id`;

const INSERT_PIECES_SQL = `
  INSERT INTO pavement_piece (ibge_code, reference_month, osm_id, segment_id,
    administrative_division_id, regional_division_id, band, street, street_meters, meters, measured_on)
  SELECT $1, $2::date, p.*
  FROM unnest($3::bigint[], $4::int[], $5::bigint[], $6::bigint[], $7::text[], $8::text[],
              $9::float8[], $10::float8[], $11::date[]) AS p`;

/** Grava o resumo mensal na base propria. A transacao e de quem chama (`UnitOfWork`). */
export class PavementSummaryRepositoryPostgres implements PavementSummaryRepository {
  constructor(
    private readonly database: PostgresDatabase,
    private readonly ibgeCode: string,
  ) {}

  async listLoadedMonths(): Promise<readonly MonthVersion[]> {
    const { rows } = await this.database
      .executor()
      .query<{ month: string; fingerprint: string }>(LOADED_MONTHS_SQL, [this.ibgeCode]);
    return rows.map(({ month, fingerprint }) => ({
      month: ReferenceMonth.parse(month),
      fingerprint,
    }));
  }

  async registerDivisions(divisions: readonly Division[]): Promise<void> {
    await this.database
      .executor()
      .query(REGISTER_DIVISIONS_SQL, [
        this.ibgeCode,
        divisions.map(({ system }) => system),
        divisions.map(({ id }) => id),
        divisions.map(({ name }) => name),
        divisions.map(({ nickname }) => nickname),
        divisions.map(({ level }) => level),
        divisions.map(({ levelName }) => levelName),
        divisions.map(({ parentId }) => parentId),
      ]);
  }

  async replaceMonth(version: MonthVersion, pieces: readonly SummaryPiece[]): Promise<void> {
    const executor = this.database.executor();
    const month = version.month.firstDay();
    // Apagar o mes apaga as pecas dele (ON DELETE CASCADE).
    await executor.query(
      'DELETE FROM pavement_month WHERE ibge_code = $1 AND reference_month = $2::date',
      [this.ibgeCode, month],
    );
    await executor.query(
      `INSERT INTO pavement_month (ibge_code, reference_month, source_fingerprint, evaluated_meters)
       VALUES ($1, $2::date, $3, $4)`,
      [
        this.ibgeCode,
        month,
        version.fingerprint,
        pieces.reduce((sum, { meters }) => sum + meters, 0),
      ],
    );
    for (let start = 0; start < pieces.length; start += BATCH_SIZE) {
      const batch = pieces.slice(start, start + BATCH_SIZE);
      await executor.query(INSERT_PIECES_SQL, [
        this.ibgeCode,
        month,
        batch.map(({ osmId }) => osmId),
        batch.map(({ segmentId }) => segmentId),
        batch.map(({ administrativeDivisionId }) => administrativeDivisionId),
        batch.map(({ regionalDivisionId }) => regionalDivisionId),
        batch.map(({ band }) => band),
        batch.map(({ street }) => street),
        batch.map(({ streetMeters }) => streetMeters),
        batch.map(({ meters }) => meters),
        batch.map(({ measuredOn }) => measuredOn),
      ]);
    }
  }

  async measureLoadedMeters(month: ReferenceMonth): Promise<number> {
    const { rows } = await this.database.executor().query<{ meters: string | number }>(
      `SELECT COALESCE(SUM(meters), 0) AS meters
       FROM pavement_piece
       WHERE ibge_code = $1 AND reference_month = $2::date`,
      [this.ibgeCode, month.firstDay()],
    );
    return Number(rows[0]?.meters ?? 0);
  }
}
