import type { DivisionSystem } from '../value-objects/quality-filter.vo.js';

/**
 * Uma divisao espacial do cliente (RN-08): bairro, regional, distrito... Os nomes e os niveis variam por
 * cliente e vem da base, nunca do codigo.
 */
export interface Division {
  readonly system: DivisionSystem;
  readonly id: number;
  readonly name: string;
  readonly nickname: string | null;
  /** Nivel na hierarquia; quanto menor, mais abrangente. */
  readonly level: number;
  /** Nome do nivel, como o cliente o chama ("Bairro", "Regional"). */
  readonly levelName: string | null;
  readonly parentId: number | null;
}
