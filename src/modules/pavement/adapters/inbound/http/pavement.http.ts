import type { PavementUseCases } from '../../../pavement.module.js';
import { listBandSharesController } from './list-band-shares/list-band-shares.controller.js';
import { listDivisionExtentsController } from './list-division-extents/list-division-extents.controller.js';
import { listDivisionsController } from './list-divisions/list-divisions.controller.js';
import { listQualityIndicatorsController } from './list-quality-indicators/list-quality-indicators.controller.js';
import { listReferenceMonthsController } from './list-reference-months/list-reference-months.controller.js';
import { listSegmentPiecesController } from './list-segment-pieces/list-segment-pieces.controller.js';
import { listStreetsController } from './list-streets/list-streets.controller.js';
import { listDivisionChangesController } from './list-division-changes/list-division-changes.controller.js';
import { listBandChangesController } from './list-band-changes/list-band-changes.controller.js';
import { listAlertsController } from './list-alerts/list-alerts.controller.js';
import { refreshSummaryController } from './refresh-summary/refresh-summary.controller.js';
// intelicity:entry-imports

/** As rotas HTTP do modulo, uma por linha (ADR 0016). */
export function pavementHttp(usecases: PavementUseCases) {
  return [
    listReferenceMonthsController(usecases),
    listDivisionsController(usecases),
    listBandSharesController(usecases),
    listQualityIndicatorsController(usecases),
    listSegmentPiecesController(usecases),
    listDivisionExtentsController(usecases),
    listStreetsController(usecases),
    listDivisionChangesController(usecases),
    listBandChangesController(usecases),
    listAlertsController(usecases),
    refreshSummaryController(usecases),
    // intelicity:entries
  ];
}
