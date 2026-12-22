/**
 * As cinco faixas de qualidade (RN-01), da melhor para a pior. A ordem e regra: o indice e o nivel
 * usado para medir mudanca de faixa (RN-17).
 */
export const QUALITY_BANDS = ['excellent', 'good', 'fair', 'poor', 'very_poor'] as const;

export type QualityBand = (typeof QUALITY_BANDS)[number];

/** O nome de cada faixa como o painel mostra. */
export const QUALITY_BAND_LABELS: Readonly<Record<QualityBand, string>> = {
  excellent: 'Ótimo',
  good: 'Bom',
  fair: 'Regular',
  poor: 'Ruim',
  very_poor: 'Péssimo',
};

/** A cor de cada faixa no painel V2 (protótipo Painel_Pavimento_V2), em hexadecimal. */
export const QUALITY_BAND_COLORS: Readonly<Record<QualityBand, string>> = {
  excellent: '#3a7d4c',
  good: '#8fcf8a',
  fair: '#ecd25e',
  poor: '#e5917f',
  very_poor: '#a3302e',
};

/** Os agrupamentos de faixas (RN-03): positiva = Otimo + Bom, critica = Ruim + Pessimo. */
export const QUALITY_GROUPS = {
  positive: ['excellent', 'good'],
  fair: ['fair'],
  critical: ['poor', 'very_poor'],
} as const satisfies Readonly<Record<string, readonly QualityBand[]>>;

export type QualityGroup = keyof typeof QUALITY_GROUPS;

/** O nome de cada agrupamento como o painel mostra (RN-03). */
export const QUALITY_GROUP_LABELS: Readonly<Record<QualityGroup, string>> = {
  positive: 'Ótimo + Bom',
  fair: 'Regular',
  critical: 'Ruim + Péssimo',
};

/** O agrupamento a que a faixa pertence (RN-03). */
export function qualityGroupOf(band: QualityBand): QualityGroup {
  if (band === 'excellent' || band === 'good') return 'positive';
  if (band === 'fair') return 'fair';
  return 'critical';
}

/** Extensao, em metros, de cada faixa. Faixa sem segmento vale zero, nunca falta. */
export type BandExtents = Readonly<Record<QualityBand, number>>;

export function emptyBandExtents(): Record<QualityBand, number> {
  return { excellent: 0, good: 0, fair: 0, poor: 0, very_poor: 0 };
}
