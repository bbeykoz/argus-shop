import type { Market } from '@argus/types';

/** Sebepler, kanıt türleri ve kanıt zorunluluğu ortak pakette (ADR-0044, ADR-0085). */
export {
  EVIDENCE_IMAGE_TYPES,
  EVIDENCE_TYPES,
  EVIDENCE_VIDEO_TYPES,
  evidenceKindOf,
  evidenceRequired,
  needsReturn,
  OPENABLE_DISPUTE_REASONS,
  reasonsFor,
} from '@argus/types';

/** İçerikten tür doğrulaması için okunan baş kısım. */
export const SNIFF_BYTES = 16;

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

/** Tarayıcının yüklediği geçici dosya: sipariş başına (depo yaşam döngüsü temizler). */
export const evidenceUploadPrefix = (market: Market, orderId: string) =>
  `uploads/disputes/${market.toLowerCase()}/${orderId}/`;

/** İşlenmiş kanıtın kalıcı, gizli yeri. */
export const evidencePrefix = (market: Market, orderId: string) =>
  `disputes/${market.toLowerCase()}/${orderId}/`;
