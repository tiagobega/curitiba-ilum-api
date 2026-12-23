import { z } from 'zod';
import type { RefreshSummaryOutput } from '../../../../application/refresh-summary.usecase.js';

export const refreshSummaryResponse = z.object({
  loaded_months: z
    .array(z.string())
    .describe(
      'Meses novos ou corrigidos que entraram agora, AAAA-MM, do mais recente ao mais antigo.',
    ),
  empty_months: z
    .array(z.string())
    .describe('Meses que a origem anuncia sem nenhum trecho. O que já estava gravado foi mantido.'),
  unchanged_months: z.number().int().describe('Quantos meses já estavam em dia.'),
});

export function toRefreshSummaryResponse(
  output: RefreshSummaryOutput,
): z.infer<typeof refreshSummaryResponse> {
  return {
    loaded_months: output.loaded.map(String),
    empty_months: output.empty.map(String),
    unchanged_months: output.upToDate,
  };
}
