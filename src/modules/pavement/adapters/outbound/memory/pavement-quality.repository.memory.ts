import type { DivisionExtent } from '../../../domain/entities/division-extent.entity.js';
import type { DivisionMonthExtent } from '../../../domain/entities/division-month-extent.entity.js';
import type { Division } from '../../../domain/entities/division.entity.js';
import type { SegmentPiece } from '../../../domain/entities/segment-piece.entity.js';
import type { StreetTransition } from '../../../domain/entities/street-transition.entity.js';
import type { PavementQualityRepository } from '../../../domain/ports/pavement-quality.repository.js';
import {
  emptyBandExtents,
  QUALITY_BANDS,
  type BandExtents,
  type QualityBand,
} from '../../../domain/value-objects/quality-band.vo.js';
import type {
  DivisionSystem,
  QualityFilter,
} from '../../../domain/value-objects/quality-filter.vo.js';
import { ReferenceMonth } from '../../../domain/value-objects/reference-month.vo.js';

/** Um trecho de 10 m e as divisoes onde ele esta. */
export interface MemoryStretch {
  readonly length: number;
  readonly administrativeDivisionId: number | null;
  readonly regionalDivisionId: number | null;
}

/** Um segmento de 100 m num mes de referencia, como a linha do fato com os seus trechos. */
export interface MemorySegmentMonth {
  readonly osmId: number;
  readonly segmentId: number;
  /** `AAAA-MM`. */
  readonly month: string;
  readonly band: QualityBand;
  readonly street: string | null;
  readonly stretches: readonly MemoryStretch[];
  /** Dia da medicao (`AAAA-MM-DD`); ausente, o primeiro dia do mes. */
  readonly measuredOn?: string;
}

export interface MemoryPavementData {
  readonly segments: readonly MemorySegmentMonth[];
  readonly divisions: readonly Division[];
}

const STRETCH_DIVISION = {
  administrative: 'administrativeDivisionId',
  regional: 'regionalDivisionId',
} as const satisfies Record<DivisionSystem, keyof MemoryStretch>;

/** Implementacao em memoria: a dos testes, com o mesmo contrato observavel da do Postgres. */
export class PavementQualityRepositoryMemory implements PavementQualityRepository {
  constructor(private readonly data: MemoryPavementData = { segments: [], divisions: [] }) {}

  listReferenceMonths(): Promise<readonly ReferenceMonth[]> {
    const months = new Set(this.data.segments.map((segment) => segment.month));
    return Promise.resolve([...months].map((month) => ReferenceMonth.parse(month)));
  }

  listDivisionsInUse(system: DivisionSystem): Promise<readonly Division[]> {
    const byId = new Map(
      this.data.divisions
        .filter((division) => division.system === system)
        .map((division) => [division.id, division]),
    );
    const result = new Map<number, Division>();
    for (const segment of this.data.segments) {
      for (const stretch of segment.stretches) {
        let id = stretch[STRETCH_DIVISION[system]];
        while (id !== null && !result.has(id)) {
          const division = byId.get(id);
          if (division === undefined) break;
          result.set(id, division);
          id = division.parentId;
        }
      }
    }
    return Promise.resolve([...result.values()]);
  }

  measureBandExtents(month: ReferenceMonth, filter: QualityFilter): Promise<BandExtents> {
    const extents = emptyBandExtents();
    for (const { row, stretch } of this.selectedStretches(month, filter)) {
      extents[row.band] += stretch.length;
    }
    return Promise.resolve(extents);
  }

  listSegmentPieces(
    month: ReferenceMonth,
    filter: QualityFilter,
    limit: number,
  ): Promise<readonly SegmentPiece[]> {
    const names = new Map(
      this.data.divisions.map((division) => [
        `${division.system}:${String(division.id)}`,
        division,
      ]),
    );
    const nameOf = (system: DivisionSystem, id: number | null) =>
      id === null ? null : (names.get(`${system}:${String(id)}`)?.name ?? null);

    const pieces = new Map<string, { sort: number[]; piece: SegmentPiece }>();
    for (const { row, stretch, streetMeters } of this.selectedStretches(month, filter)) {
      const key = [
        row.osmId,
        row.segmentId,
        stretch.administrativeDivisionId,
        stretch.regionalDivisionId,
      ].join(':');
      const current = pieces.get(key);
      if (current !== undefined) {
        pieces.set(key, {
          sort: current.sort,
          piece: { ...current.piece, meters: current.piece.meters + stretch.length },
        });
        continue;
      }
      pieces.set(key, {
        sort: [
          row.osmId,
          row.segmentId,
          stretch.administrativeDivisionId ?? Number.MAX_SAFE_INTEGER,
          stretch.regionalDivisionId ?? Number.MAX_SAFE_INTEGER,
        ],
        piece: {
          segmentId: `${String(row.osmId)}-${String(row.segmentId)}`,
          osmId: row.osmId,
          street: row.street,
          administrativeDivision: nameOf('administrative', stretch.administrativeDivisionId),
          regionalDivision: nameOf('regional', stretch.regionalDivisionId),
          band: row.band,
          meters: stretch.length,
          streetMeters,
          month,
          measuredOn: row.measuredOn ?? month.firstDay(),
        },
      });
    }
    // Mesma ordem do Postgres: segmento e depois os ids das divisoes, sem divisao por ultimo.
    const ordered = [...pieces.values()].sort((a, b) => {
      for (let index = 0; index < a.sort.length; index += 1) {
        const difference = (a.sort[index] ?? 0) - (b.sort[index] ?? 0);
        if (difference !== 0) return difference;
      }
      return 0;
    });
    return Promise.resolve(ordered.slice(0, limit).map(({ piece }) => piece));
  }

  listDivisionExtents(
    months: readonly ReferenceMonth[] | 'all',
    filter: QualityFilter,
    limit: number,
  ): Promise<readonly DivisionExtent[]> {
    const wanted =
      months === 'all'
        ? [...new Set(this.data.segments.map((segment) => segment.month))].map((month) =>
            ReferenceMonth.parse(month),
          )
        : months;
    const rows = new Map<string, { sort: number[]; extent: DivisionExtent }>();
    for (const month of wanted) {
      for (const { row, stretch } of this.selectedStretches(month, filter)) {
        const sort = [
          month.year * 100 + month.month,
          stretch.administrativeDivisionId ?? Number.MAX_SAFE_INTEGER,
          stretch.regionalDivisionId ?? Number.MAX_SAFE_INTEGER,
          QUALITY_BANDS.indexOf(row.band),
        ];
        const key = sort.join(':');
        const current = rows.get(key);
        rows.set(key, {
          sort,
          extent: current
            ? { ...current.extent, meters: current.extent.meters + stretch.length }
            : {
                month,
                administrativeDivision: this.nameOf(
                  'administrative',
                  stretch.administrativeDivisionId,
                ),
                regionalDivision: this.nameOf('regional', stretch.regionalDivisionId),
                band: row.band,
                meters: stretch.length,
              },
        });
      }
    }
    return Promise.resolve(
      [...rows.values()]
        .sort((a, b) => compareSort(a.sort, b.sort))
        .slice(0, limit)
        .map(({ extent }) => extent),
    );
  }

  measureStreetTransitions(
    month: ReferenceMonth,
    previous: ReferenceMonth | null,
    filter: QualityFilter,
    limit: number,
  ): Promise<readonly StreetTransition[]> {
    const before = new Map(
      this.data.segments
        .filter((segment) => segment.month === previous?.toString())
        .map((segment) => [`${String(segment.osmId)}-${String(segment.segmentId)}`, segment.band]),
    );
    const rows = new Map<string, StreetTransition>();
    for (const { row, stretch, streetMeters } of this.selectedStretches(month, filter)) {
      const previousBand = before.get(`${String(row.osmId)}-${String(row.segmentId)}`) ?? null;
      const key = JSON.stringify([row.street, row.band, previousBand]);
      rows.set(key, {
        street: row.street,
        streetMeters,
        band: row.band,
        previousBand,
        meters: (rows.get(key)?.meters ?? 0) + stretch.length,
      });
    }
    return Promise.resolve([...rows.values()].slice(0, limit));
  }

  measureDivisionMonths(
    system: DivisionSystem,
    months: readonly ReferenceMonth[],
    filter: QualityFilter,
  ): Promise<readonly DivisionMonthExtent[]> {
    const rows = new Map<string, DivisionMonthExtent>();
    for (const month of months) {
      for (const { row, stretch } of this.selectedStretches(month, filter)) {
        const divisionId = stretch[STRETCH_DIVISION[system]];
        const key = JSON.stringify([month.toString(), divisionId, row.band]);
        rows.set(key, {
          month,
          divisionId,
          band: row.band,
          meters: (rows.get(key)?.meters ?? 0) + stretch.length,
        });
      }
    }
    return Promise.resolve([...rows.values()]);
  }

  private nameOf(system: DivisionSystem, id: number | null): string | null {
    if (id === null) return null;
    return (
      this.data.divisions.find((division) => division.system === system && division.id === id)
        ?.name ?? null
    );
  }

  /** Os trechos de 10 m do mes que passam no recorte, com a extensao do logradouro (RN-10). */
  private *selectedStretches(month: ReferenceMonth, filter: QualityFilter) {
    const rows = this.data.segments.filter((segment) => segment.month === month.toString());
    const streetLengths = new Map<string | null, number>();
    for (const row of rows) {
      streetLengths.set(row.street, (streetLengths.get(row.street) ?? 0) + lengthOf(row));
    }
    const administrative = this.withDescendants('administrative', filter.administrativeDivisionIds);
    const regional = this.withDescendants('regional', filter.regionalDivisionIds);

    for (const row of rows) {
      if (filter.street !== undefined && row.street !== filter.street) continue;
      const streetMeters = streetLengths.get(row.street) ?? 0;
      if (filter.streetLengthMin !== undefined && streetMeters < filter.streetLengthMin) continue;
      if (filter.streetLengthMax !== undefined && streetMeters > filter.streetLengthMax) continue;
      for (const stretch of row.stretches) {
        if (!matches(administrative, stretch.administrativeDivisionId)) continue;
        if (!matches(regional, stretch.regionalDivisionId)) continue;
        yield { row, stretch, streetMeters };
      }
    }
  }

  /** As divisoes escolhidas e todas as descendentes; `undefined` quando nao ha filtro. */
  private withDescendants(
    system: DivisionSystem,
    ids: readonly number[],
  ): ReadonlySet<number> | undefined {
    if (ids.length === 0) return undefined;
    const selected = new Set(ids);
    let grew = true;
    while (grew) {
      grew = false;
      for (const division of this.data.divisions) {
        if (
          division.system === system &&
          division.parentId !== null &&
          selected.has(division.parentId) &&
          !selected.has(division.id)
        ) {
          selected.add(division.id);
          grew = true;
        }
      }
    }
    return selected;
  }
}

function lengthOf(row: MemorySegmentMonth): number {
  return row.stretches.reduce((sum, stretch) => sum + stretch.length, 0);
}

function matches(selected: ReadonlySet<number> | undefined, id: number | null): boolean {
  return selected === undefined || (id !== null && selected.has(id));
}

function compareSort(a: readonly number[], b: readonly number[]): number {
  for (let index = 0; index < a.length; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}
