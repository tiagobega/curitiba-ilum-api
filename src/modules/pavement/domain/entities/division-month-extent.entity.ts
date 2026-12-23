import type { QualityBand } from '../value-objects/quality-band.vo.js';
import type { ReferenceMonth } from '../value-objects/reference-month.vo.js';

/** A extensao de uma faixa numa divisao de um sistema, num mes, pelo id da divisao na origem. */
export interface DivisionMonthExtent {
  readonly month: ReferenceMonth;
  /** Nulo para o trecho sem divisao neste sistema. */
  readonly divisionId: number | null;
  readonly band: QualityBand;
  readonly meters: number;
}
