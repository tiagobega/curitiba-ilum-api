import { z } from 'zod';
import type {
  ListAlertsInput,
  ListAlertsOutput,
} from '../../../../application/list-alerts.usecase.js';
import {
  ALERT_TYPES,
  CONTINUOUS_WORSENING,
  type Alert,
  type AlertType,
} from '../../../../domain/value-objects/alert.vo.js';
import { QUALITY_BAND_LABELS } from '../../../../domain/value-objects/quality-band.vo.js';
import { DIVISION_SYSTEMS } from '../../../../domain/value-objects/quality-filter.vo.js';
import {
  qualityFilterQuery,
  roundMeters,
  roundPct,
  toQualityFilterInput,
} from '../common/quality-filter.dto.js';

export const listAlertsQuery = z
  .object({
    ...qualityFilterQuery,
    division_system: z
      .enum(DIVISION_SYSTEMS)
      .default('regional')
      .describe('Sistema de divisão do alerta de região: regional (padrão) ou administrative.'),
    division_level: z.coerce
      .number()
      .int()
      .min(0)
      .max(100)
      .optional()
      .describe('Nível do alerta de região. Ausente, o mais alto com mais de uma divisão.'),
  })
  .strict();

export function toListAlertsInput(query: z.output<typeof listAlertsQuery>): ListAlertsInput {
  return {
    ...toQualityFilterInput(query),
    system: query.division_system,
    ...(query.division_level === undefined ? {} : { level: query.division_level }),
  };
}

const TYPE_LABELS: Readonly<Record<AlertType, string>> = {
  sharp_worsening: 'Piora brusca',
  division_continuous_worsening: 'Região em piora contínua',
};
const LABELS = ALERT_TYPES.map((type) => TYPE_LABELS[type]) as [string, ...string[]];

export const listAlertsResponse = z.object({
  data: z
    .array(
      z.object({
        month: z.string().describe('Mês de referência, AAAA-MM.'),
        alert_type: z.enum(ALERT_TYPES).describe('Tipo do alerta (RN-23).'),
        alert_label: z.enum(LABELS).describe('Nome do alerta como o painel mostra.'),
        street: z
          .string()
          .nullable()
          .describe('Logradouro do alerta; nulo no alerta de região e em segmentos sem nome.'),
        division: z.string().nullable().describe('Divisão do alerta; nula no de logradouro.'),
        value: z.number().describe('Valor medido, na unidade de unit.'),
        unit: z
          .enum(['m', 'p.p.'])
          .describe('m: extensão que caiu de faixa. p.p.: alta acumulada de Ruim + Péssimo.'),
        detail: z.string().describe('O que foi medido, em texto pronto para a tela.'),
        threshold: z.string().describe('O limite que disparou o alerta, em texto.'),
      }),
    )
    .describe('Uma linha por alerta do mês; vazia quando não há nenhum.'),
});

const METERS = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const PCT = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const CONTINUOUS_THRESHOLD = `${String(CONTINUOUS_WORSENING.consecutiveMonths)} meses seguidos de alta, com pelo menos ${METERS.format(CONTINUOUS_WORSENING.minEvaluatedMeters)} m avaliados em cada mês`;

function describeAlert(alert: Alert) {
  if (alert.type === 'sharp_worsening') {
    return {
      street: alert.street,
      division: null,
      value: roundMeters(alert.meters),
      unit: 'm' as const,
      detail: alert.changes
        .map(
          ({ from, to, meters }) =>
            `${QUALITY_BAND_LABELS[from]} → ${QUALITY_BAND_LABELS[to]} (${METERS.format(meters)} m)`,
        )
        .join('; '),
      threshold: 'Qualquer extensão que caiu 2 faixas ou mais',
    };
  }
  return {
    street: null,
    division: alert.division,
    value: roundPct(alert.increasePp),
    unit: 'p.p.' as const,
    detail: alert.criticalPcts.map((pct) => `${PCT.format(pct)}%`).join(' → '),
    threshold: CONTINUOUS_THRESHOLD,
  };
}

export function toListAlertsResponse(output: ListAlertsOutput): z.infer<typeof listAlertsResponse> {
  return {
    data: output.alerts.map((alert) => ({
      month: output.month.toString(),
      alert_type: alert.type,
      alert_label: TYPE_LABELS[alert.type],
      ...describeAlert(alert),
    })),
  };
}
