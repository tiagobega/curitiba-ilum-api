import type { Division } from '../entities/division.entity.js';
import type { SummaryPiece } from '../entities/summary-piece.entity.js';
import type { MonthVersion } from '../value-objects/month-version.vo.js';
import type { DivisionSystem } from '../value-objects/quality-filter.vo.js';
import type { ReferenceMonth } from '../value-objects/reference-month.vo.js';

/** A base de origem do pavimento, que e de outro time. So a carga mensal a le (ADRs 0001 e 0005). */
export interface PavementSourceRepository {
  /** Os meses com dados e a impressao digital de cada um, em qualquer ordem. */
  listMonthVersions(): Promise<readonly MonthVersion[]>;

  /** As divisoes do sistema usadas pelos segmentos da cidade, com as ancestrais. */
  listDivisionsInUse(system: DivisionSystem): Promise<readonly Division[]>;

  /** As pecas do mes, em qualquer ordem. Faixa fora da escala nao entra. */
  readMonthPieces(month: ReferenceMonth): Promise<readonly SummaryPiece[]>;

  /** A extensao avaliada do mes, somada dos trechos sem passar pelas pecas: e a conferencia da carga. */
  measureEvaluatedMeters(month: ReferenceMonth): Promise<number>;
}
