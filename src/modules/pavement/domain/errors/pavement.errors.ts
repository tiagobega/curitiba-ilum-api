import { NotFoundError } from '../../../../core/errors/application-error.js';
import type { ReferenceMonth } from '../value-objects/reference-month.vo.js';

/** O mes pedido nao tem dados para esta cidade. */
export class ReferenceMonthNotAvailableError extends NotFoundError {
  override readonly code = 'REFERENCE_MONTH_NOT_AVAILABLE';

  constructor(month: ReferenceMonth) {
    super(`No pavement quality data for reference month ${month.toString()}.`);
  }
}

/** A cidade ainda nao tem nenhum mes com dados. */
export class NoPavementDataError extends NotFoundError {
  override readonly code = 'NO_PAVEMENT_DATA';

  constructor() {
    super('No pavement quality data for this city.');
  }
}
