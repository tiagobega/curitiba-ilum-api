import type { Clock } from '../../../core/contracts/clock.js';
import type { PavementQualityRepository } from '../domain/ports/pavement-quality.repository.js';
import {
  QUALITY_BAND_LABELS,
  QUALITY_BANDS,
  type QualityBand,
} from '../domain/value-objects/quality-band.vo.js';
import {
  DIVISION_SYSTEMS,
  type DivisionSystem,
} from '../domain/value-objects/quality-filter.vo.js';
import {
  defaultReferenceMonth,
  type ReferenceMonth,
} from '../domain/value-objects/reference-month.vo.js';

/**
 * As bases que o painel pode mostrar para esta cidade. Sem a base, o elemento some da tela em vez de
 * aparecer vazio (RN-11). A base de Curitiba tem so a qualidade por faixa (spec, "Fora de escopo").
 */
export interface PanelDatasets {
  readonly fleetTime: boolean;
  readonly detections: boolean;
  readonly resurfacing: boolean;
  readonly roadClass: boolean;
}

const DATASETS: PanelDatasets = {
  fleetTime: false,
  detections: false,
  resurfacing: false,
  roadClass: false,
};

export interface DivisionLevel {
  readonly level: number;
  readonly name: string | null;
}

export interface DescribePavementPanelOutput {
  /** Do mais recente para o mais antigo. */
  readonly referenceMonths: readonly ReferenceMonth[];
  readonly defaultMonth: ReferenceMonth | null;
  readonly bands: readonly { readonly band: QualityBand; readonly label: string }[];
  readonly divisionSystems: readonly {
    readonly system: DivisionSystem;
    readonly levels: readonly DivisionLevel[];
  }[];
  readonly datasets: PanelDatasets;
}

/** O que o painel precisa saber antes de montar a tela: periodo, faixas, filtros e bases. */
export class DescribePavementPanelUseCase {
  constructor(
    private readonly repository: PavementQualityRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<DescribePavementPanelOutput> {
    const [months, ...divisions] = await Promise.all([
      this.repository.listReferenceMonths(),
      ...DIVISION_SYSTEMS.map((system) => this.repository.listDivisionsInUse(system)),
    ]);

    return {
      referenceMonths: [...months].sort((a, b) => b.compare(a)),
      defaultMonth: defaultReferenceMonth(months, this.clock.now()),
      bands: QUALITY_BANDS.map((band) => ({ band, label: QUALITY_BAND_LABELS[band] })),
      divisionSystems: DIVISION_SYSTEMS.map((system, index) => {
        const levels = new Map<number, string | null>();
        for (const division of divisions[index] ?? []) {
          if (!levels.has(division.level) || levels.get(division.level) === null) {
            levels.set(division.level, division.levelName);
          }
        }
        return {
          system,
          levels: [...levels].sort(([a], [b]) => a - b).map(([level, name]) => ({ level, name })),
        };
      }),
      datasets: DATASETS,
    };
  }
}
