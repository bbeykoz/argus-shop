import { createHmac, timingSafeEqual } from 'node:crypto';

/** Geliştirme taklitlerinin (ödeme, kargo) imza başlığı: `t=<ms>,v1=<hex>`. */
export const DEV_SIGNATURE_HEADER = 'x-argus-dev-signature';
/** İmzadaki zaman damgasının kabul aralığı (tekrar saldırısına karşı). */
const SIGNATURE_TOLERANCE_MS = 5 * 60_000;

type Headers = Readonly<Record<string, string | string[] | undefined>>;

export class DevSignatureError extends Error {
  constructor(message = 'Bildirim imzası geçersiz') {
    super(message);
    this.name = 'DevSignatureError';
  }
}

function hmac(secret: string, timestamp: string, rawBody: Buffer): string {
  return createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex');
}

/** HMAC-SHA256(`t.gövde`) imza başlığı üretir. */
export function signDevBody(secret: string, rawBody: Buffer, now: Date): Record<string, string> {
  const timestamp = String(now.getTime());
  return { [DEV_SIGNATURE_HEADER]: `t=${timestamp},v1=${hmac(secret, timestamp, rawBody)}` };
}

/** İmzayı ve zamanı doğrular (sabit zamanlı karşılaştırma); geçersizse `DevSignatureError`. */
export function verifyDevBody(secret: string, headers: Headers, rawBody: Buffer, now: Date): void {
  const header = headers[DEV_SIGNATURE_HEADER];
  const value = Array.isArray(header) ? header[0] : header;
  const match = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(value ?? '');
  if (!match) throw new DevSignatureError();
  const [, timestamp, signature] = match as unknown as [string, string, string];
  if (Math.abs(now.getTime() - Number(timestamp)) > SIGNATURE_TOLERANCE_MS) {
    throw new DevSignatureError('Bildirim zaman aşımı');
  }
  const expected = hmac(secret, timestamp, rawBody);
  if (!timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'))) {
    throw new DevSignatureError();
  }
}
