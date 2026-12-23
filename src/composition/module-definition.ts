import type { HttpRoute } from '../apps/api/http-route.js';
import type { JobDefinition } from '../apps/job/job-definition.js';

/**
 * O que um modulo entrega ao backend (ADR 0019 da factory).
 *
 * A montagem do modulo (`<modulo>.module.ts`) cria os casos de uso uma vez e devolve, por canal, as
 * entradas que oferece. Cada servico pega o seu canal: a api as rotas, o worker os workers, o job os
 * jobs. Um canal so existe aqui se o servico correspondente existe no backend.
 */
export interface ModuleDefinition {
  /** O nome do modulo, igual ao da pasta em `src/modules/`. */
  readonly name: string;
  readonly http?: readonly HttpRoute[];
  readonly jobs?: readonly JobDefinition[];
}
