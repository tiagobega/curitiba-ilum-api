import type { ReferenceMonth } from './reference-month.vo.js';

/** Um mes e a impressao digital do conteudo dele na origem: mudou o dado, muda a impressao. */
export interface MonthVersion {
  readonly month: ReferenceMonth;
  readonly fingerprint: string;
}

/** Diferenca tolerada entre a soma da origem e a do resumo: so o arredondamento de ponto flutuante. */
const TOLERANCE_METERS = 1;

export function sameExtent(sourceMeters: number, summaryMeters: number): boolean {
  return Math.abs(sourceMeters - summaryMeters) <= TOLERANCE_METERS;
}

/** Os meses novos ou alterados na origem, do mais recente ao mais antigo. */
export function monthsToLoad(
  source: readonly MonthVersion[],
  loaded: readonly MonthVersion[],
): readonly MonthVersion[] {
  const known = new Map(loaded.map(({ month, fingerprint }) => [month.toString(), fingerprint]));
  return source
    .filter(({ month, fingerprint }) => known.get(month.toString()) !== fingerprint)
    .sort((a, b) => b.month.toString().localeCompare(a.month.toString()));
}
