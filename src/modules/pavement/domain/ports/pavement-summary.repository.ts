import type { Division } from '../entities/division.entity.js';
import type { SummaryPiece } from '../entities/summary-piece.entity.js';
import type { MonthVersion } from '../value-objects/month-version.vo.js';
import type { ReferenceMonth } from '../value-objects/reference-month.vo.js';

/** O lado de escrita do resumo mensal, na base propria do servico (ADR 0005). */
export interface PavementSummaryRepository {
  /** Os meses ja carregados, com a impressao digital da origem no momento da carga. */
  listLoadedMonths(): Promise<readonly MonthVersion[]>;

  /** Grava as divisoes, atualizando as que ja existem. Nunca apaga: um mes antigo pode usa-las. */
  registerDivisions(divisions: readonly Division[]): Promise<void>;

  /** Troca o conteudo do mes inteiro. Rodar de novo com os mesmos dados da o mesmo resultado. */
  replaceMonth(version: MonthVersion, pieces: readonly SummaryPiece[]): Promise<void>;

  /** A extensao gravada no mes. */
  measureLoadedMeters(month: ReferenceMonth): Promise<number>;
}
