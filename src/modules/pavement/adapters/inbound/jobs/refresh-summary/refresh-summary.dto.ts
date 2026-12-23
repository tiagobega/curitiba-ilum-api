import { z } from 'zod';
import type { RefreshSummaryInput } from '../../../../application/refresh-summary.usecase.js';
import { ReferenceMonth } from '../../../../domain/value-objects/reference-month.vo.js';

/** Sem argumentos, so os meses novos ou alterados. `--month=2026-11` ou `--all` forcam a recarga. */
export const refreshSummaryArgs = z
  .object({
    month: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use AAAA-MM.')
      .transform((value) => ReferenceMonth.parse(value))
      .optional(),
    all: z.literal(true).optional(),
  })
  .strict()
  .refine(({ month, all }) => month === undefined || all === undefined, {
    error: 'Use --month or --all, not both.',
  });

export function toRefreshSummaryInput(
  args: z.output<typeof refreshSummaryArgs>,
  signal: AbortSignal,
): RefreshSummaryInput {
  return {
    signal,
    ...(args.month === undefined ? {} : { month: args.month }),
    ...(args.all === undefined ? {} : { all: args.all }),
  };
}
