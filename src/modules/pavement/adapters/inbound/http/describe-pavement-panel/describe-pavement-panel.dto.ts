import { z } from 'zod';
import type { DescribePavementPanelOutput } from '../../../../application/describe-pavement-panel.usecase.js';
import { QUALITY_BANDS } from '../../../../domain/value-objects/quality-band.vo.js';
import { DIVISION_SYSTEMS } from '../../../../domain/value-objects/quality-filter.vo.js';

export const describePavementPanelQuery = z.object({}).strict();

export const describePavementPanelResponse = z.object({
  reference_months: z
    .array(z.string())
    .describe('Meses com dados, AAAA-MM, do mais recente para o mais antigo.'),
  default_month: z
    .string()
    .nullable()
    .describe('Mês em que o painel abre (RN-04); nulo sem dados.'),
  bands: z
    .array(z.object({ band: z.enum(QUALITY_BANDS), label: z.string() }))
    .describe('As faixas de qualidade, da melhor para a pior.'),
  division_systems: z
    .array(
      z.object({
        system: z.enum(DIVISION_SYSTEMS),
        levels: z.array(z.object({ level: z.number().int(), name: z.string().nullable() })),
      }),
    )
    .describe(
      'Os sistemas de divisão e os níveis de cada um, do mais abrangente ao mais detalhado.',
    ),
  datasets: z
    .object({
      fleet_time: z.boolean(),
      detections: z.boolean(),
      resurfacing: z.boolean(),
      road_class: z.boolean(),
    })
    .describe('Bases disponíveis para a cidade; sem a base, o elemento não aparece (RN-11).'),
});

export function toDescribePavementPanelResponse(
  output: DescribePavementPanelOutput,
): z.infer<typeof describePavementPanelResponse> {
  return {
    reference_months: output.referenceMonths.map((month) => month.toString()),
    default_month: output.defaultMonth?.toString() ?? null,
    bands: output.bands.map(({ band, label }) => ({ band, label })),
    division_systems: output.divisionSystems.map(({ system, levels }) => ({
      system,
      levels: levels.map(({ level, name }) => ({ level, name })),
    })),
    datasets: {
      fleet_time: output.datasets.fleetTime,
      detections: output.datasets.detections,
      resurfacing: output.datasets.resurfacing,
      road_class: output.datasets.roadClass,
    },
  };
}
