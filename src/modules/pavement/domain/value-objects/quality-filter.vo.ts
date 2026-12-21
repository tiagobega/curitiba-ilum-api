import { ValidationError } from '../../../../core/errors/application-error.js';

/** Os dois sistemas de divisao espacial do cliente (RN-08). */
export const DIVISION_SYSTEMS = ['administrative', 'regional'] as const;
export type DivisionSystem = (typeof DIVISION_SYSTEMS)[number];

/**
 * O recorte pedido pelo painel (secao 4 dos requisitos). Lista vazia de divisoes significa "todas";
 * uma divisao escolhida inclui as suas descendentes.
 */
export interface QualityFilter {
  readonly administrativeDivisionIds: readonly number[];
  readonly regionalDivisionIds: readonly number[];
  /** Nome exato do logradouro. */
  readonly street?: string;
  /** Extensao do logradouro na cidade, em metros (RN-10). */
  readonly streetLengthMin?: number;
  readonly streetLengthMax?: number;
}

export const NO_FILTER: QualityFilter = { administrativeDivisionIds: [], regionalDivisionIds: [] };

/** Recusa o recorte que nao pode ter resultado por construcao. */
export function assertValidFilter(filter: QualityFilter): QualityFilter {
  const { streetLengthMin: min, streetLengthMax: max } = filter;
  if (min !== undefined && max !== undefined && min > max) {
    throw new ValidationError('street_length_min must not be greater than street_length_max.');
  }
  return filter;
}
