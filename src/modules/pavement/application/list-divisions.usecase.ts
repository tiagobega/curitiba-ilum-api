import type { Division } from '../domain/entities/division.entity.js';
import type { PavementQualityRepository } from '../domain/ports/pavement-quality.repository.js';
import type { DivisionSystem } from '../domain/value-objects/quality-filter.vo.js';

export interface ListDivisionsInput {
  readonly system: DivisionSystem;
}

/** Do nivel mais abrangente para o mais detalhado e, no nivel, por nome. */
export type ListDivisionsOutput = readonly Division[];

/** As divisoes de um sistema para o filtro em cascata (RF-COM-03). */
export class ListDivisionsUseCase {
  constructor(private readonly repository: PavementQualityRepository) {}

  async execute(input: ListDivisionsInput): Promise<ListDivisionsOutput> {
    const divisions = await this.repository.listDivisionsInUse(input.system);
    return [...divisions].sort(
      (a, b) => a.level - b.level || a.name.localeCompare(b.name, 'pt-BR') || a.id - b.id,
    );
  }
}
