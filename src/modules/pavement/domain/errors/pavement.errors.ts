import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../core/errors/application-error.js';
import type { DivisionSystem } from '../value-objects/quality-filter.vo.js';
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

/** O recorte tem mais pecas de segmento do que uma resposta carrega (ADR 0002). */
export class TooManySegmentsError extends ValidationError {
  override readonly code = 'TOO_MANY_SEGMENTS';

  constructor(limit: number) {
    super(
      `The cut has more than ${String(limit)} segment pieces. Narrow it with a division or street filter.`,
    );
  }
}

/** O recorte tem mais linhas de extensao do que uma resposta carrega (ADR 0003). */
export class TooManyExtentRowsError extends ValidationError {
  override readonly code = 'TOO_MANY_ROWS';

  constructor(limit: number) {
    super(
      `The cut has more than ${String(limit)} extent rows. Narrow it with a month or division filter.`,
    );
  }
}

/** O recorte tem mais linhas por logradouro do que uma resposta carrega (ADR 0004). */
export class TooManyStreetRowsError extends ValidationError {
  override readonly code = 'TOO_MANY_ROWS';

  constructor(limit: number) {
    super(
      `The cut has more than ${String(limit)} street rows. Narrow it with a division or street filter.`,
    );
  }
}

/** O sistema de divisao nao tem o nivel pedido nesta cidade. */
export class UnknownDivisionLevelError extends ValidationError {
  override readonly code = 'UNKNOWN_DIVISION_LEVEL';

  constructor(system: DivisionSystem, level: number) {
    super(`No ${system} division at level ${String(level)} in this city.`);
  }
}

/** O filtro pede uma divisao que a cidade nao tem. */
export class UnknownDivisionError extends ValidationError {
  override readonly code = 'UNKNOWN_DIVISION';

  constructor(system: DivisionSystem, name: string) {
    super(`No ${system} division named "${name}" in this city.`);
  }
}

/** Uma atualizacao por vez: a segunda e recusada em vez de esperar (ADR 0006). */
export class RefreshInProgressError extends ConflictError {
  override readonly code = 'REFRESH_IN_PROGRESS';

  constructor() {
    super('A pavement refresh is already in progress.');
  }
}

/** A soma gravada nao bate com a da origem: a carga do mes e desfeita (ADR 0005). */
export class MonthLoadMismatchError extends ConflictError {
  override readonly code = 'MONTH_LOAD_MISMATCH';

  constructor(month: ReferenceMonth, sourceMeters: number, loadedMeters: number) {
    super(
      `Month ${month.toString()} has ${String(sourceMeters)} m in the source and ${String(loadedMeters)} m in the summary.`,
    );
  }
}
