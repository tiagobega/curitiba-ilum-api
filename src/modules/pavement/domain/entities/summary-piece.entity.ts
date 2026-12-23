import type { QualityBand } from '../value-objects/quality-band.vo.js';

/** A parte de um segmento num par de divisoes, num mes, como o resumo a guarda (ADR 0005). */
export interface SummaryPiece {
  readonly osmId: number;
  readonly segmentId: number;
  readonly administrativeDivisionId: number | null;
  readonly regionalDivisionId: number | null;
  readonly band: QualityBand;
  readonly street: string | null;
  /** Extensao do logradouro na cidade, no mes (RN-10). */
  readonly streetMeters: number;
  readonly meters: number;
  /** Dia da medicao (`AAAA-MM-DD`). */
  readonly measuredOn: string | null;
}
