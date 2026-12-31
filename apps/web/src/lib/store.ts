import type { SellerLevel } from '@argus/config';
import type { PresenceState } from '@argus/types';

/** Satıcı mağaza sayfası istatistikleri (API `publicProfile.stats`, ADR-0043). */
export interface StoreStats {
  readonly windowDays: number;
  /** Açılıştan bugüne tamamlanan satış. */
  readonly totalSales: number;
  readonly completedSales: number;
  /** Başarılı teslim oranı (0–1); yeterli sipariş yoksa null. */
  readonly successRate: number | null;
  /** Dijitalde ödeme → teslim ortalaması (dakika). */
  readonly digitalDeliveryMinutes: number | null;
  /** Fizikselde ödeme → kargolama ortalaması (dakika). */
  readonly shippingMinutes: number | null;
  /** Ortalama puan (Faz 8i); yeterli yorum yoksa null. */
  readonly rating: number | null;
  readonly reviewCount: number;
  /** Satıcı seviyesi (ADR-0129); yoksa null. */
  readonly level: SellerLevel | null;
}

export interface PublicProfile {
  readonly id: string;
  readonly displayName: string;
  readonly bio: string | null;
  readonly avatarUrl: string | null;
  readonly type: 'INDIVIDUAL' | 'BUSINESS';
  readonly memberSince: string;
  readonly badges: readonly string[];
  readonly trustScore: number;
  readonly stats: StoreStats;
  /** Satıcı çevrimiçi durumunu gizlediyse null. */
  readonly presence: PresenceState | null;
  /** Etkin mağazası (ADR-0057). */
  readonly store?: { readonly slug: string; readonly name: string } | null;
  /** Satıcı takipçisi sayısı (ADR-0133). */
  readonly followers?: number;
  /** Tatildeyse dönüş anı (ADR-0136). */
  readonly awayUntil?: string | null;
}

export type DurationUnit = 'minutes' | 'hours' | 'days';

/**
 * Ortalama süreyi okunur birime çevirir: 2 saate kadar dakika, 2 güne kadar saat, sonra gün
 * (saat ve gün bir ondalıkla). Metin ICU `select` ile çevrilir.
 */
export function durationParts(minutes: number): { unit: DurationUnit; value: number } {
  if (minutes < 120) return { unit: 'minutes', value: Math.round(minutes) };
  if (minutes < 48 * 60) return { unit: 'hours', value: Math.round(minutes / 6) / 10 };
  return { unit: 'days', value: Math.round(minutes / 144) / 10 };
}
