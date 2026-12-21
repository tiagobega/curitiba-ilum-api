import { z } from 'zod';
import type { QualityFilter } from '../../../../domain/value-objects/quality-filter.vo.js';
import { ReferenceMonth } from '../../../../domain/value-objects/reference-month.vo.js';

/** Teto de divisoes por filtro: o painel escolhe poucas; mais que isso e abuso. */
const MAX_DIVISIONS = 200;

/** Aceita `?x=1&x=2` e `?x=1,2`. */
const divisionIds = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((value) =>
    (value === undefined ? [] : [value].flat())
      .flatMap((item) => item.split(','))
      .map((item) => item.trim())
      .filter((item) => item !== ''),
  )
  .pipe(
    z
      .array(
        z
          .string()
          .regex(/^[1-9]\d{0,17}$/, 'Use ids inteiros positivos.')
          .transform(Number),
      )
      .max(MAX_DIVISIONS),
  );

const meters = z.coerce.number().min(0).max(1_000_000);

/** Os filtros comuns das abas 1 a 3 (secao 4 dos requisitos), em snake_case na borda. */
export const qualityFilterQuery = {
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM.')
    .optional()
    .describe('Mês de referência, AAAA-MM. Ausente, o último mês consolidado (RN-04).'),
  administrative_division_id: divisionIds.describe(
    'Divisões administrativas; cada uma inclui as descendentes. Repita o parâmetro ou separe por vírgula.',
  ),
  regional_division_id: divisionIds.describe(
    'Divisões regionais; cada uma inclui as descendentes. Repita o parâmetro ou separe por vírgula.',
  ),
  street: z.string().trim().min(1).max(200).optional().describe('Nome exato do logradouro.'),
  street_length_min: meters.optional().describe('Extensão mínima do logradouro, em metros.'),
  street_length_max: meters.optional().describe('Extensão máxima do logradouro, em metros.'),
};

type QualityFilterQuery = z.output<z.ZodObject<typeof qualityFilterQuery>>;

/** A fronteira fala snake_case; o interior, camelCase. */
export function toQualityFilterInput(query: QualityFilterQuery): {
  readonly month?: ReferenceMonth;
  readonly filter: QualityFilter;
} {
  const filter: QualityFilter = {
    administrativeDivisionIds: query.administrative_division_id,
    regionalDivisionIds: query.regional_division_id,
    ...(query.street === undefined ? {} : { street: query.street }),
    ...(query.street_length_min === undefined ? {} : { streetLengthMin: query.street_length_min }),
    ...(query.street_length_max === undefined ? {} : { streetLengthMax: query.street_length_max }),
  };
  return query.month === undefined
    ? { filter }
    : { month: ReferenceMonth.parse(query.month), filter };
}

/** Percentual e p.p. com 1 casa; metros sem casas (RN-12). */
export function roundPct(value: number): number;
export function roundPct(value: number | null): number | null;
export function roundPct(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10) / 10;
}

export function roundMeters(value: number): number {
  return Math.round(value);
}
