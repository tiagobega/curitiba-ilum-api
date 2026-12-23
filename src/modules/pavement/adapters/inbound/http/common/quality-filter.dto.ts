import { z } from 'zod';
import type { QualityFilterByName } from '../../../../domain/value-objects/quality-filter.vo.js';
import { ReferenceMonth } from '../../../../domain/value-objects/reference-month.vo.js';

const meters = z.coerce.number().min(0).max(1_000_000);
const divisionName = z.string().trim().min(1).max(200);

/**
 * Os filtros comuns das abas 1 a 3 (secao 4 dos requisitos). Divisoes vao pelo nome: e o valor que o
 * painel mostra no filtro e devolve no parametro (opcoes em GET /v1/pavement/divisions, campo name).
 */
export const qualityFilterQuery = {
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM.')
    .optional()
    .describe(
      'Mês de referência, AAAA-MM (opções em GET /v1/pavement/months, campo month). Ausente, o último mês consolidado (RN-04).',
    ),
  administrative_division: divisionName
    .optional()
    .describe(
      'Divisão administrativa (ex.: bairro), pelo nome, de qualquer nível; inclui as divisões dentro dela. Opções em GET /v1/pavement/divisions?system=administrative, campo name.',
    ),
  regional_division: divisionName
    .optional()
    .describe(
      'Divisão regional (ex.: regional), pelo nome, de qualquer nível; inclui as divisões dentro dela. Opções em GET /v1/pavement/divisions?system=regional, campo name.',
    ),
  street: z.string().trim().min(1).max(200).optional().describe('Logradouro, pelo nome exato.'),
  street_length_min: meters
    .optional()
    .describe('Extensão mínima do logradouro na cidade, em metros (RN-10).'),
  street_length_max: meters
    .optional()
    .describe('Extensão máxima do logradouro na cidade, em metros (RN-10).'),
};

type QualityFilterQuery = z.output<z.ZodObject<typeof qualityFilterQuery>>;

/** A fronteira fala snake_case; o interior, camelCase. */
export function toQualityFilterInput(query: QualityFilterQuery): {
  readonly month?: ReferenceMonth;
  readonly filter: QualityFilterByName;
} {
  const filter: QualityFilterByName = {
    ...(query.administrative_division === undefined
      ? {}
      : { administrativeDivision: query.administrative_division }),
    ...(query.regional_division === undefined ? {} : { regionalDivision: query.regional_division }),
    ...(query.street === undefined ? {} : { street: query.street }),
    ...(query.street_length_min === undefined ? {} : { streetLengthMin: query.street_length_min }),
    ...(query.street_length_max === undefined ? {} : { streetLengthMax: query.street_length_max }),
  };
  return query.month === undefined
    ? { filter }
    : { month: ReferenceMonth.parse(query.month), filter };
}

/** O cabecalho comum das respostas de resumo: o mes mostrado e o comparado. */
export const comparedMonths = {
  month: z.string().describe('Mês de referência dos números, AAAA-MM.'),
  previous_month: z
    .string()
    .nullable()
    .describe('Mês comparado, AAAA-MM; nulo quando o mês anterior não tem dados.'),
};

/** Percentual e p.p. com 1 casa; metros sem casas (RN-12). */
export function roundPct(value: number): number;
export function roundPct(value: number | null): number | null;
export function roundPct(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10) / 10;
}

export function roundMeters(value: number): number;
export function roundMeters(value: number | null): number | null;
export function roundMeters(value: number | null): number | null {
  return value === null ? null : Math.round(value);
}
