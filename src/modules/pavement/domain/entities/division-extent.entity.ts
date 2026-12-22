import type { QualityBand } from '../value-objects/quality-band.vo.js';
import type { ReferenceMonth } from '../value-objects/reference-month.vo.js';

/**
 * A extensao de uma faixa num par de divisoes (administrativa e regional), num mes. E o "cubo" que o
 * painel soma e filtra no navegador: com ele saem os cartoes, a distribuicao, a evolucao mes a mes e o
 * recorte por regiao, sem mandar um segmento por linha (ADR 0003).
 */
export interface DivisionExtent {
  readonly month: ReferenceMonth;
  readonly administrativeDivision: string | null;
  readonly regionalDivision: string | null;
  readonly band: QualityBand;
  readonly meters: number;
}
