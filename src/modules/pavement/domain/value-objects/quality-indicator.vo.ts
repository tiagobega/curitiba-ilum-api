import type { QualitySummary } from './quality-summary.vo.js';

/** Os cartoes de resumo da Visao geral (RF-VG-02 a 04), um indicador por cartao. */
export const QUALITY_INDICATORS = [
  'evaluated_meters',
  'positive_share',
  'fair_share',
  'critical_share',
] as const;
export type QualityIndicatorKey = (typeof QUALITY_INDICATORS)[number];

export const QUALITY_INDICATOR_LABELS: Readonly<Record<QualityIndicatorKey, string>> = {
  evaluated_meters: 'Metros avaliados',
  positive_share: 'Ótimo + Bom',
  fair_share: 'Regular',
  critical_share: 'Ruim + Péssimo',
};

/** Como ler a variacao: subir e melhorar, subir e piorar, ou nenhum dos dois (RN-07). */
export const ASSESSMENTS = ['improved', 'worsened', 'unchanged', 'neutral'] as const;
export type Assessment = (typeof ASSESSMENTS)[number];

export interface QualityIndicator {
  readonly indicator: QualityIndicatorKey;
  /** Valor principal do cartao: metros, para a extensao; %, para as parcelas. */
  readonly value: number | null;
  readonly unit: 'm' | '%';
  /** Extensao em metros por tras do valor. */
  readonly meters: number;
  /** Variacao contra o mes anterior: % para metros, p.p. para parcelas (RN-07). */
  readonly change: number | null;
  readonly changeUnit: '%' | 'p.p.';
  /** Nula quando nao ha mes anterior para comparar. */
  readonly assessment: Assessment | null;
}

/** Subir a parcela positiva e melhorar; subir a critica e piorar; o resto so muda. */
const DIRECTION: Readonly<Record<QualityIndicatorKey, 1 | -1 | 0>> = {
  evaluated_meters: 0,
  positive_share: 1,
  fair_share: 0,
  critical_share: -1,
};

/** A leitura da variacao de um indicador; nula quando nao ha o que comparar. */
export function assess(indicator: QualityIndicatorKey, change: number | null): Assessment | null {
  if (change === null) return null;
  const direction = DIRECTION[indicator];
  if (direction === 0) return 'neutral';
  // A variacao e exibida com 1 casa (RN-12): o que aparece como 0,0 nao pode vir pintado de piora.
  if (Math.round(change * 10) === 0) return 'unchanged';
  return change * direction > 0 ? 'improved' : 'worsened';
}

/** Os indicadores do resumo, na ordem dos cartoes. */
export function qualityIndicators(summary: QualitySummary): readonly QualityIndicator[] {
  const share = (
    indicator: QualityIndicatorKey,
    group: keyof QualitySummary['groups'],
  ): QualityIndicator => {
    const { meters, sharePct, sharePctChangePp } = summary.groups[group];
    return {
      indicator,
      value: sharePct,
      unit: '%',
      meters,
      change: sharePctChangePp,
      changeUnit: 'p.p.',
      assessment: assess(indicator, sharePctChangePp),
    };
  };
  return [
    {
      indicator: 'evaluated_meters',
      value: summary.evaluatedMeters,
      unit: 'm',
      meters: summary.evaluatedMeters,
      change: summary.evaluatedMetersChangePct,
      changeUnit: '%',
      assessment: assess('evaluated_meters', summary.evaluatedMetersChangePct),
    },
    share('positive_share', 'positive'),
    share('fair_share', 'fair'),
    share('critical_share', 'critical'),
  ];
}
