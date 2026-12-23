import type { QualityBand } from '../value-objects/quality-band.vo.js';

/**
 * A extensao de um logradouro que esta numa faixa no mes e estava em outra (ou na mesma) no mes
 * anterior. Somar por faixa atual da a tabela por logradouro; comparar as duas faixas da as mudancas
 * (RN-17).
 */
export interface StreetTransition {
  readonly street: string | null;
  /** Extensao do logradouro na cidade, no mes (RN-10). */
  readonly streetMeters: number;
  readonly band: QualityBand;
  /** Nula quando o segmento nao tem faixa no mes anterior. */
  readonly previousBand: QualityBand | null;
  readonly meters: number;
}
