import { createHmac, timingSafeEqual } from 'node:crypto';

const SIGNATURE = /^sha256=([a-f0-9]{64})$/u;
const TIMESTAMP = /^\d{1,12}$/u;

/** Janela padrao de aceitacao de uma entrega, para os dois lados do relogio. */
export const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300;

/**
 * A assinatura de uma entrega: HMAC-SHA256 de `<timestamp>.<corpo cru>`, no formato `sha256=<hex>`.
 * O emissor calcula o mesmo valor e o manda em `x-webhook-signature`, com o timestamp (segundos Unix)
 * em `x-webhook-timestamp`.
 */
export function webhookSignature(
  rawBody: string | Buffer,
  timestamp: string,
  secret: string,
): string {
  return `sha256=${createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex')}`;
}

export interface WebhookDelivery {
  readonly rawBody: string | Buffer;
  readonly signature: string | undefined;
  readonly timestamp: string | undefined;
}

export interface WebhookVerification {
  readonly secret: string;
  readonly nowMs: number;
  readonly toleranceSeconds: number;
}

/**
 * Verifica a assinatura da entrega e a idade do timestamp (ADR 0024).
 *
 * A assinatura cobre o timestamp: sem isso, uma entrega capturada poderia ser reenviada a qualquer
 * momento. Fora da janela, a entrega e recusada mesmo com assinatura correta. O corpo precisa ser o
 * cru, byte a byte, e a comparacao e de tempo constante.
 */
export function hasValidWebhookSignature(
  delivery: WebhookDelivery,
  verification: WebhookVerification,
): boolean {
  const { signature, timestamp } = delivery;
  const supplied = signature === undefined ? undefined : SIGNATURE.exec(signature)?.[1];
  if (supplied === undefined || timestamp === undefined || !TIMESTAMP.test(timestamp)) return false;
  const ageSeconds = Math.abs(verification.nowMs / 1_000 - Number(timestamp));
  if (ageSeconds > verification.toleranceSeconds) return false;
  const expected = createHmac('sha256', verification.secret)
    .update(`${timestamp}.`)
    .update(delivery.rawBody)
    .digest();
  return timingSafeEqual(expected, Buffer.from(supplied, 'hex'));
}
