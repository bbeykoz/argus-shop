import type { Fulfillment, OrderStatus } from './order.js';

/**
 * Uyuşmazlık kuralları (Faz 7, ADR-0044, ADR-0085): sebepler, kanıt türleri ve kanıt
 * zorunluluğu. API doğrulaması ve web formu aynı kuralı buradan okur.
 */

/** Alıcının seçebileceği sebepler. */
export const OPENABLE_DISPUTE_REASONS = [
  'NOT_ARRIVED',
  'NOT_AS_DESCRIBED',
  'DAMAGED',
  'COUNTERFEIT',
  'MISSING_PARTS',
  'NOT_WORKING',
  'DEAL_NOT_COMPLETED',
] as const;

/** Bütün sebepler: `ACCOUNT_RECOVERED`'ı sistem açar (hesap geri alma bildirimi). */
export const DISPUTE_REASONS = [...OPENABLE_DISPUTE_REASONS, 'ACCOUNT_RECOVERED'] as const;
export type DisputeReason = (typeof DISPUTE_REASONS)[number];

/** Kanıt olarak kabul edilen dosya türleri. */
export const EVIDENCE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const EVIDENCE_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'] as const;
export const EVIDENCE_TYPES = [...EVIDENCE_IMAGE_TYPES, ...EVIDENCE_VIDEO_TYPES] as const;

export function evidenceKindOf(contentType: string): 'IMAGE' | 'VIDEO' | null {
  if ((EVIDENCE_IMAGE_TYPES as readonly string[]).includes(contentType)) return 'IMAGE';
  if ((EVIDENCE_VIDEO_TYPES as readonly string[]).includes(contentType)) return 'VIDEO';
  return null;
}

/** Teslim şekline göre seçilebilen sebepler; ilanla tutarsız sebep reddedilir. */
const REASONS: Record<'PHYSICAL' | 'DIGITAL' | 'DEPOSIT', readonly DisputeReason[]> = {
  PHYSICAL: ['NOT_ARRIVED', 'NOT_AS_DESCRIBED', 'DAMAGED', 'COUNTERFEIT', 'MISSING_PARTS'],
  DIGITAL: ['NOT_WORKING', 'NOT_AS_DESCRIBED', 'MISSING_PARTS'],
  // Kapora (Faz 8h): randevuda satış olmadı veya araç/taşınmaz ilandakinden farklı çıktı.
  DEPOSIT: ['DEAL_NOT_COMPLETED', 'NOT_AS_DESCRIBED'],
};

export function reasonsFor(fulfillment: Fulfillment): readonly DisputeReason[] {
  if (fulfillment === 'DIGITAL') return REASONS.DIGITAL;
  return fulfillment === 'DEPOSIT' ? REASONS.DEPOSIT : REASONS.PHYSICAL;
}

/** Formda gösterilen sebepler: kargo teslim bildirmeden yalnızca "ürün gelmedi". */
export function disputeReasons(
  fulfillment: Fulfillment,
  status: OrderStatus,
): readonly DisputeReason[] {
  const reasons = reasonsFor(fulfillment);
  return reasons === REASONS.PHYSICAL && status === 'SHIPPED' ? ['NOT_ARRIVED'] : reasons;
}

/**
 * "Ürün gelmedi"de (kargo kayıtları var) ve kaporada "satış olmadı"da (noter/tapu kaydı yoktur,
 * taraflar anlatır) kanıt isteğe bağlı; diğerlerinde en az bir dosya.
 */
export const evidenceRequired = (reason: DisputeReason): boolean =>
  reason !== 'NOT_ARRIVED' && reason !== 'DEAL_NOT_COMPLETED';

/**
 * Satıcı kabul ederse ürün iade kargosuyla geri gelmeli mi: fiziksel ürün alıcının elindeyse.
 * Gelmeyen ürün, dijital teslim ve kaporada (ürün alıcıya geçmedi) iade doğrudan yapılır.
 */
export const needsReturn = (fulfillment: Fulfillment, reason: DisputeReason): boolean =>
  fulfillment !== 'DIGITAL' && fulfillment !== 'DEPOSIT' && reason !== 'NOT_ARRIVED';
