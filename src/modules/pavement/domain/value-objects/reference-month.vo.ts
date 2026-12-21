import { ValidationError } from '../../../../core/errors/application-error.js';

const FORMAT = /^(\d{4})-(0[1-9]|1[0-2])$/;
/** Os dados de um mes ficam disponiveis a partir deste dia do mes seguinte (RN-04). */
const CONSOLIDATION_DAY = 3;
const TIME_ZONE = 'America/Sao_Paulo';

/** Um mes de referencia (`AAAA-MM`): o mes cujos dados o painel exibe. */
export class ReferenceMonth {
  private constructor(
    readonly year: number,
    readonly month: number,
  ) {}

  static parse(value: string): ReferenceMonth {
    const match = FORMAT.exec(value);
    if (match === null) {
      throw new ValidationError(`Reference month must be YYYY-MM, got "${value}".`);
    }
    return new ReferenceMonth(Number(match[1]), Number(match[2]));
  }

  /** O mes que contem o instante, no fuso de Sao Paulo. */
  static containing(instant: Date): { readonly month: ReferenceMonth; readonly day: number } {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(instant);
    const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
    return { month: new ReferenceMonth(part('year'), part('month')), day: part('day') };
  }

  /** O ultimo mes consolidado no instante (RN-04): de 3/out a 2/nov, setembro. */
  static lastConsolidatedAt(instant: Date): ReferenceMonth {
    const today = ReferenceMonth.containing(instant);
    const previous = today.month.previous();
    return today.day >= CONSOLIDATION_DAY ? previous : previous.previous();
  }

  previous(): ReferenceMonth {
    return this.month === 1
      ? new ReferenceMonth(this.year - 1, 12)
      : new ReferenceMonth(this.year, this.month - 1);
  }

  /** Primeiro dia do mes, `AAAA-MM-01`: o formato de `data_filtro` na origem. */
  firstDay(): string {
    return `${this.toString()}-01`;
  }

  compare(other: ReferenceMonth): number {
    return this.year - other.year || this.month - other.month;
  }

  equals(other: ReferenceMonth): boolean {
    return this.compare(other) === 0;
  }

  toString(): string {
    return `${String(this.year)}-${String(this.month).padStart(2, '0')}`;
  }
}

/**
 * O mes que o painel abre (RN-04): o mais recente com dados que ja esteja consolidado. Sem nenhum
 * consolidado, o mais recente com dados; sem dados, nenhum.
 */
export function defaultReferenceMonth(
  available: readonly ReferenceMonth[],
  now: Date,
): ReferenceMonth | null {
  const sorted = [...available].sort((a, b) => b.compare(a));
  const consolidated = ReferenceMonth.lastConsolidatedAt(now);
  return sorted.find((month) => month.compare(consolidated) <= 0) ?? sorted[0] ?? null;
}
