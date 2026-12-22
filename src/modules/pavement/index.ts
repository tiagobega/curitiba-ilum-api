/**
 * A API publica do modulo pavement (ADR 0015): o unico arquivo que outro modulo pode importar.
 *
 * Exporta os tipos dos casos de uso que outros modulos podem chamar e os tipos dos eventos que este
 * modulo publica. Nunca entidade, porta ou adapter: eles ficam dentro do modulo.
 */
export type {
  ListDivisionExtentsInput,
  ListDivisionExtentsOutput,
  ListDivisionExtentsUseCase,
} from './application/list-division-extents.usecase.js';
export type {
  ListDivisionsInput,
  ListDivisionsOutput,
  ListDivisionsUseCase,
} from './application/list-divisions.usecase.js';
export type {
  ListReferenceMonthsOutput,
  ListReferenceMonthsUseCase,
} from './application/list-reference-months.usecase.js';
export type {
  ListSegmentPiecesInput,
  ListSegmentPiecesOutput,
  ListSegmentPiecesUseCase,
} from './application/list-segment-pieces.usecase.js';
export type {
  SummarizeQualityInput,
  SummarizeQualityOutput,
  SummarizeQualityUseCase,
} from './application/summarize-quality.usecase.js';
// intelicity:public-api
