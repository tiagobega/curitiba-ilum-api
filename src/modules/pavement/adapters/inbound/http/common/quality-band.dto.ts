import {
  QUALITY_BAND_LABELS,
  QUALITY_BANDS,
} from '../../../../domain/value-objects/quality-band.vo.js';

/** Os nomes das faixas na ordem delas, para o `enum` das respostas. */
export const BAND_LABELS = QUALITY_BANDS.map((band) => QUALITY_BAND_LABELS[band]) as [
  string,
  ...string[],
];
