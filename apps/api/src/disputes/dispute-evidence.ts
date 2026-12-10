import type { Market } from '@argus/types';
import type { DisputeReason, EvidenceKind, Fulfillment } from '../generated/prisma/client.js';

/** Kanıt olarak kabul edilen dosya türleri (Faz 7a, ADR-0044). */
export const EVIDENCE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const EVIDENCE_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'] as const;
export const EVIDENCE_TYPES = [...EVIDENCE_IMAGE_TYPES, ...EVIDENCE_VIDEO_TYPES] as const;

/** İçerikten tür doğrulaması için okunan baş kısım. */
export const SNIFF_BYTES = 16;

export function evidenceKindOf(contentType: string): EvidenceKind | null {
  if ((EVIDENCE_IMAGE_TYPES as readonly string[]).includes(contentType)) return 'IMAGE';
  if ((EVIDENCE_VIDEO_TYPES as readonly string[]).includes(contentType)) return 'VIDEO';
  return null;
}

/**
 * Videonun gerçekten bildirilen türde olup olmadığı (dosyanın baş baytlarından): MP4 ve
 * QuickTime `ftyp` kutusuyla, WebM EBML imzasıyla başlar. Görseller sharp ile çözülerek
 * doğrulanır.
 */
export function videoMatches(contentType: string, head: Uint8Array): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
  if (contentType === 'video/webm') {
    return head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  }
  if (head.length < 12 || ascii(4, 8) !== 'ftyp') return false;
  const brand = ascii(8, 12);
  return contentType === 'video/quicktime' ? brand === 'qt  ' : brand !== 'qt  ';
}

/** Teslim şekline göre seçilebilen sebepler; ilanla tutarsız sebep reddedilir. */
const REASONS: Record<'PHYSICAL' | 'DIGITAL', readonly DisputeReason[]> = {
  PHYSICAL: ['NOT_ARRIVED', 'NOT_AS_DESCRIBED', 'DAMAGED', 'COUNTERFEIT', 'MISSING_PARTS'],
  DIGITAL: ['NOT_WORKING', 'NOT_AS_DESCRIBED', 'MISSING_PARTS'],
};

export function reasonsFor(fulfillment: Fulfillment): readonly DisputeReason[] {
  return fulfillment === 'DIGITAL' ? REASONS.DIGITAL : REASONS.PHYSICAL;
}

/** "Ürün gelmedi"de kanıt isteğe bağlı (kargo kayıtları var); diğerlerinde en az bir dosya. */
export const evidenceRequired = (reason: DisputeReason) => reason !== 'NOT_ARRIVED';

/**
 * Satıcı kabul ederse ürün iade kargosuyla geri gelmeli mi: fiziksel ürün alıcının elindeyse.
 * Gelmeyen ürün ve dijital teslimde iade doğrudan yapılır.
 */
export const needsReturn = (fulfillment: Fulfillment, reason: DisputeReason) =>
  fulfillment !== 'DIGITAL' && reason !== 'NOT_ARRIVED';

/** Tarayıcının yüklediği geçici dosya: sipariş başına (depo yaşam döngüsü temizler). */
export const evidenceUploadPrefix = (market: Market, orderId: string) =>
  `uploads/disputes/${market.toLowerCase()}/${orderId}/`;

/** İşlenmiş kanıtın kalıcı, gizli yeri. */
export const evidencePrefix = (market: Market, orderId: string) =>
  `disputes/${market.toLowerCase()}/${orderId}/`;
