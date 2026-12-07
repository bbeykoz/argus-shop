import { createHash } from 'node:crypto';

/** Başlangıç verisinin ad alanı (UUIDv5). Değiştirilirse kimlikler değişir: değiştirmeyin. */
const NAMESPACE = Buffer.from('8f1d2c6e4b7a4e2f9c3d5a6b7e8f9012', 'hex');

/**
 * Addan türetilen sabit kimlik (RFC 4122 UUIDv5). Başlangıç verisi her markette aynı kimliklerle
 * oluşur; böylece TR ve BG katalogları birbirine eşlenebilir (ADR-0010).
 */
export function stableId(name: string): string {
  const hash = createHash('sha1').update(NAMESPACE).update(name, 'utf8').digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
