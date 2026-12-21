import { ValidationError } from '../../../../core/errors/application-error.js';
import type { Division } from '../entities/division.entity.js';
import { UnknownDivisionError } from '../errors/pavement.errors.js';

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

/**
 * O recorte como o painel o envia: divisoes pelo nome, que e o valor que a pessoa escolhe no filtro.
 * O nome vale em qualquer nivel do sistema (um bairro, uma regional, a propria cidade).
 */
export interface QualityFilterByName {
  readonly administrativeDivision?: string;
  readonly regionalDivision?: string;
  readonly street?: string;
  readonly streetLengthMin?: number;
  readonly streetLengthMax?: number;
}

/** Compara nomes sem diferenciar caixa, acento e espacos repetidos. */
export function normalizeDivisionName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

/**
 * Troca o nome de cada divisao pelos ids das divisoes do sistema com esse nome. Um nome que nao existe
 * e recusado: virar "todas" ou "nenhuma" esconderia um erro de digitacao atras de um numero.
 */
export function resolveFilterByName(
  filter: QualityFilterByName,
  divisions: {
    readonly administrative: readonly Division[];
    readonly regional: readonly Division[];
  },
): QualityFilter {
  const idsOf = (system: DivisionSystem, name: string | undefined): readonly number[] => {
    if (name === undefined) return [];
    const wanted = normalizeDivisionName(name);
    const ids = divisions[system]
      .filter((division) => normalizeDivisionName(division.name) === wanted)
      .map((division) => division.id);
    if (ids.length === 0) throw new UnknownDivisionError(system, name);
    return ids;
  };
  return {
    administrativeDivisionIds: idsOf('administrative', filter.administrativeDivision),
    regionalDivisionIds: idsOf('regional', filter.regionalDivision),
    ...(filter.street === undefined ? {} : { street: filter.street }),
    ...(filter.streetLengthMin === undefined ? {} : { streetLengthMin: filter.streetLengthMin }),
    ...(filter.streetLengthMax === undefined ? {} : { streetLengthMax: filter.streetLengthMax }),
  };
}

/** Recusa o recorte que nao pode ter resultado por construcao. */
export function assertValidFilter(filter: QualityFilter): QualityFilter {
  const { streetLengthMin: min, streetLengthMax: max } = filter;
  if (min !== undefined && max !== undefined && min > max) {
    throw new ValidationError('street_length_min must not be greater than street_length_max.');
  }
  return filter;
}
