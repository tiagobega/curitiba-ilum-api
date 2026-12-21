import type { PavementUseCases } from '../../../pavement.module.js';
import { describePavementPanelController } from './describe-pavement-panel/describe-pavement-panel.controller.js';
import { listDivisionsController } from './list-divisions/list-divisions.controller.js';
import { summarizeQualityController } from './summarize-quality/summarize-quality.controller.js';
// intelicity:entry-imports

/** As rotas HTTP do modulo, uma por linha (ADR 0016). */
export function pavementHttp(usecases: PavementUseCases) {
  return [
    describePavementPanelController(usecases),
    listDivisionsController(usecases),
    summarizeQualityController(usecases),
    // intelicity:entries
  ];
}
