import type { Lock } from '../../../core/contracts/lock.js';
import type { UnitOfWork } from '../../../core/contracts/unit-of-work.js';
import {
  MonthLoadMismatchError,
  ReferenceMonthNotAvailableError,
  RefreshInProgressError,
} from '../domain/errors/pavement.errors.js';
import type { PavementSourceRepository } from '../domain/ports/pavement-source.repository.js';
import type { PavementSummaryRepository } from '../domain/ports/pavement-summary.repository.js';
import {
  monthsToLoad,
  sameExtent,
  type MonthVersion,
} from '../domain/value-objects/month-version.vo.js';
import type { ReferenceMonth } from '../domain/value-objects/reference-month.vo.js';

const LOCK_KEY = 'pavement.refresh-summary';
/** Prazo do lock se o processo morrer no meio. Depois dele, o usuario consegue pedir de novo. */
const LOCK_TTL_MS = 15 * 60_000;

export interface RefreshSummaryInput {
  /** Um mes, para recarregar mesmo sem mudanca na origem. */
  readonly month?: ReferenceMonth;
  /** Todos os meses, mesmo sem mudanca na origem. */
  readonly all?: boolean;
  /** Abortado, termina o mes em andamento e para. */
  readonly signal?: AbortSignal;
}

export interface RefreshSummaryOutput {
  readonly loaded: readonly ReferenceMonth[];
  /** Meses que a origem anuncia mas que vieram sem nenhuma peca: o que estava gravado fica. */
  readonly empty: readonly ReferenceMonth[];
  readonly upToDate: number;
}

/**
 * Traz para a base propria os meses novos ou alterados na origem, quando alguem pede (ADRs 0005 e
 * 0006). Uma execucao por vez, venha da rota ou do comando. Cada mes e uma transacao:
 * a API ve o mes anterior a carga ou o mes inteiro, nunca metade.
 */
export class RefreshSummaryUseCase {
  constructor(
    private readonly source: PavementSourceRepository,
    private readonly summary: PavementSummaryRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly lock: Lock,
  ) {}

  async execute(input: RefreshSummaryInput = {}): Promise<RefreshSummaryOutput> {
    const outcome = await this.lock.runExclusive(LOCK_KEY, LOCK_TTL_MS, () => this.refresh(input));
    if (!outcome.acquired) throw new RefreshInProgressError();
    return outcome.value;
  }

  private async refresh(input: RefreshSummaryInput): Promise<RefreshSummaryOutput> {
    // A impressao digital e lida antes do conteudo: se a origem mudar no meio, a proxima carga refaz.
    const available = await this.source.listMonthVersions();
    const pending = await this.choose(available, input);
    await this.refreshDivisions();

    const loaded: ReferenceMonth[] = [];
    const empty: ReferenceMonth[] = [];
    for (const version of pending) {
      if (input.signal?.aborted === true) break;
      ((await this.load(version)) ? loaded : empty).push(version.month);
    }
    return { loaded, empty, upToDate: available.length - pending.length };
  }

  private async choose(
    available: readonly MonthVersion[],
    { month, all }: RefreshSummaryInput,
  ): Promise<readonly MonthVersion[]> {
    if (month !== undefined) {
      const wanted = available.filter((version) => version.month.equals(month));
      if (wanted.length === 0) throw new ReferenceMonthNotAvailableError(month);
      return wanted;
    }
    return monthsToLoad(available, all === true ? [] : await this.summary.listLoadedMonths());
  }

  private async refreshDivisions(): Promise<void> {
    const [administrative, regional] = await Promise.all([
      this.source.listDivisionsInUse('administrative'),
      this.source.listDivisionsInUse('regional'),
    ]);
    await this.unitOfWork.run(() =>
      this.summary.registerDivisions([...administrative, ...regional]),
    );
  }

  private async load(version: MonthVersion): Promise<boolean> {
    const pieces = await this.source.readMonthPieces(version.month);
    if (pieces.length === 0) return false;
    const expected = await this.source.measureEvaluatedMeters(version.month);
    await this.unitOfWork.run(async () => {
      await this.summary.replaceMonth(version, pieces);
      const actual = await this.summary.measureLoadedMeters(version.month);
      if (!sameExtent(expected, actual)) {
        throw new MonthLoadMismatchError(version.month, expected, actual);
      }
    });
    return true;
  }
}
