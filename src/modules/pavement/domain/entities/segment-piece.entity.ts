import type { QualityBand } from '../value-objects/quality-band.vo.js';
import type { ReferenceMonth } from '../value-objects/reference-month.vo.js';

/**
 * A parte de um segmento de 100 m que cai numa divisao administrativa e numa regional, num mes de
 * referencia. Um segmento dentro de uma so divisao e uma peca so; um que cruza a fronteira vira uma
 * peca por lado, com a extensao dos seus trechos de 10 m (RN-09). Somar `meters` nunca conta duas
 * vezes a mesma extensao.
 */
export interface SegmentPiece {
  /** `osm_id-segment_id`: o segmento de 100 m. */
  readonly segmentId: string;
  readonly osmId: number;
  readonly street: string | null;
  readonly administrativeDivision: string | null;
  readonly regionalDivision: string | null;
  readonly band: QualityBand;
  readonly meters: number;
  /** Extensao do logradouro na cidade, no mes (RN-10). */
  readonly streetMeters: number;
  readonly month: ReferenceMonth;
  /** Dia da medicao que vale no mes (`AAAA-MM-DD`); anterior ao mes quando o dado e repetido (RN-05). */
  readonly measuredOn: string | null;
}

/** A faixa vem de uma medicao de mes anterior, repetida no mes de referencia (RN-05). */
export function isRepeatedMeasurement(piece: SegmentPiece): boolean {
  return piece.measuredOn !== null && piece.measuredOn < piece.month.firstDay();
}
