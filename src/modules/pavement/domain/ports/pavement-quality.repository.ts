import type { DivisionExtent } from '../entities/division-extent.entity.js';
import type { DivisionMonthExtent } from '../entities/division-month-extent.entity.js';
import type { Division } from '../entities/division.entity.js';
import type { SegmentPiece } from '../entities/segment-piece.entity.js';
import type { StreetTransition } from '../entities/street-transition.entity.js';
import type { BandExtents } from '../value-objects/quality-band.vo.js';
import type { DivisionSystem, QualityFilter } from '../value-objects/quality-filter.vo.js';
import type { ReferenceMonth } from '../value-objects/reference-month.vo.js';

/**
 * As perguntas do painel a base de qualidade do pavimento de uma cidade. Somente leitura (ADR 0001).
 */
export interface PavementQualityRepository {
  /** Os meses de referencia com dados, em qualquer ordem. */
  listReferenceMonths(): Promise<readonly ReferenceMonth[]>;

  /** As divisoes do sistema usadas pelos segmentos da cidade, com as ancestrais. */
  listDivisionsInUse(system: DivisionSystem): Promise<readonly Division[]>;

  /**
   * A extensao avaliada de cada faixa no mes, no recorte. A extensao de um segmento e a soma dos seus
   * trechos de 10 m, e o filtro de divisao vale por trecho (RN-09).
   */
  measureBandExtents(month: ReferenceMonth, filter: QualityFilter): Promise<BandExtents>;

  /**
   * As pecas de segmento do mes, no recorte, ordenadas por segmento e divisao. Devolve no maximo
   * `limit` pecas: quem chama pede uma a mais para saber se passou do teto.
   */
  listSegmentPieces(
    month: ReferenceMonth,
    filter: QualityFilter,
    limit: number,
  ): Promise<readonly SegmentPiece[]>;

  /**
   * A extensao de cada faixa por mes e par de divisoes, no recorte, em todos os meses ou so nos
   * pedidos. Ordenada por mes, divisoes (ids, sem divisao por ultimo) e faixa. A extensao do
   * logradouro (RN-10) vale por mes. Devolve no maximo `limit` linhas.
   */
  listDivisionExtents(
    months: readonly ReferenceMonth[] | 'all',
    filter: QualityFilter,
    limit: number,
  ): Promise<readonly DivisionExtent[]>;

  /**
   * A extensao de cada logradouro por faixa no mes e faixa no mes `previous`, no recorte, em qualquer
   * ordem. Sem `previous`, toda faixa anterior vem nula. Devolve no maximo `limit` linhas.
   */
  measureStreetTransitions(
    month: ReferenceMonth,
    previous: ReferenceMonth | null,
    filter: QualityFilter,
    limit: number,
  ): Promise<readonly StreetTransition[]>;

  /** A extensao de cada faixa por mes e divisao do sistema, no recorte, em qualquer ordem. */
  measureDivisionMonths(
    system: DivisionSystem,
    months: readonly ReferenceMonth[],
    filter: QualityFilter,
  ): Promise<readonly DivisionMonthExtent[]>;
}
