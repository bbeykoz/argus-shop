import type { ListingRules } from '@argus/config';
import type { ListingType } from '../catalog/catalog.service.js';
import type { FieldIssue } from '../common/app.exception.js';

export type ListingStatus =
  'DRAFT' | 'PENDING_REVIEW' | 'ACTIVE' | 'PASSIVE' | 'SOLD' | 'EXPIRED' | 'REJECTED';
export type DeliveryOption = 'PICKUP' | 'SHIPPING' | 'DIGITAL';

export const TITLE_MIN = 10;
export const TITLE_MAX = 100;
export const DESCRIPTION_MIN = 20;
export const DESCRIPTION_MAX = 5000;
export const NEIGHBORHOOD_MAX = 100;

const DAY_MS = 86_400_000;

/** Kullanıcının işlemleri ve izinli başlangıç durumları (ADR-0012). */
export const TRANSITIONS = {
  publish: ['DRAFT', 'REJECTED', 'EXPIRED'],
  deactivate: ['ACTIVE'],
  activate: ['PASSIVE'],
  sold: ['ACTIVE', 'PASSIVE'],
  renew: ['ACTIVE', 'EXPIRED'],
  remove: ['DRAFT'],
  approve: ['PENDING_REVIEW'],
  reject: ['PENDING_REVIEW', 'ACTIVE'],
} as const satisfies Record<string, readonly ListingStatus[]>;

/** İçeriği düzenlenebilen durumlar. Satılmış ve süresi dolmuş ilan düzenlenmez. */
export const EDITABLE: readonly ListingStatus[] = [
  'DRAFT',
  'PENDING_REVIEW',
  'ACTIVE',
  'PASSIVE',
  'REJECTED',
];
/** Bu durumlarda kayıt tam doğrulanır (yayındaki ilan eksik alanla kalamaz). */
export const COMPLETE_REQUIRED: readonly ListingStatus[] = ['PENDING_REVIEW', 'ACTIVE', 'PASSIVE'];
/** Bulunduğu markette herkese görünen durumlar. */
export const PUBLIC_STATUSES: readonly ListingStatus[] = ['ACTIVE', 'SOLD'];

// Satır sonu hariç kontrol karakterleri ve görünmez yön işaretleri (sahte metin yönü saldırısı).
// eslint-disable-next-line no-control-regex -- kontrol karakterleri bilerek temizlenir.
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F‎‏‪-‮⁦-⁩]/g;

/** Başlık: tek satır, boşluklar sadeleşir. */
export function normalizeLine(text: string): string {
  return text.normalize('NFC').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
}

/** Açıklama: satır sonları korunur, en fazla bir boş satır. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(CONTROL, '')
    .replace(/[ \u00A0]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Teslimat ve Güvenli Öde kuralları ilan tipine göre:
 * dijital → yalnızca dijital teslim; fiziksel ürün → elden ve/veya kargo; diğerleri dijital
 * olamaz. Güvenli Öde (Faz 5) fiziksel ürün, araç ve dijitalde.
 */
export function deliveryIssues(
  type: ListingType,
  delivery: readonly DeliveryOption[],
  safePayment: boolean,
): FieldIssue[] {
  const issues: FieldIssue[] = [];
  const digital = delivery.includes('DIGITAL');
  if (type === 'DIGITAL') {
    if (delivery.length !== 1 || !digital)
      issues.push({ field: 'delivery', code: 'invalid_value' });
  } else if (digital) {
    issues.push({ field: 'delivery', code: 'invalid_value' });
  } else if (type === 'PHYSICAL' && delivery.length === 0) {
    issues.push({ field: 'delivery', code: 'too_small' });
  }
  if (safePayment && !['PHYSICAL', 'VEHICLE', 'DIGITAL'].includes(type)) {
    issues.push({ field: 'safePayment', code: 'invalid_value' });
  }
  return issues;
}

/** İş ilanında fiyat (maaş) isteğe bağlı; diğerlerinde zorunlu. */
export const priceRequired = (type: ListingType) => type !== 'JOB';
/** Dijital üründe konum gerekmez. */
export const placeRequired = (type: ListingType) => type !== 'DIGITAL';

export type RenewCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly key: 'renewNotYet' | 'renewTooLate'; readonly days: number };

/** Yayında: bitişe `renewWindowDays` kala. Süresi dolmuş: en geç `expiredRenewDays` sonra. */
export function renewCheck(
  status: ListingStatus,
  expiresAt: Date | null,
  rules: ListingRules,
  now: Date,
): RenewCheck {
  if (!expiresAt) return { ok: true };
  const left = expiresAt.getTime() - now.getTime();
  if (status === 'ACTIVE' && left > rules.renewWindowDays * DAY_MS) {
    return { ok: false, key: 'renewNotYet', days: rules.renewWindowDays };
  }
  if (status === 'EXPIRED' && -left > rules.expiredRenewDays * DAY_MS) {
    return { ok: false, key: 'renewTooLate', days: rules.expiredRenewDays };
  }
  return { ok: true };
}

export const expiry = (rules: ListingRules, now: Date) =>
  new Date(now.getTime() + rules.durationDays * DAY_MS);

/** Son fiyat düşüşü rozet süresindeyse önceki fiyat. */
export function previousPrice(
  changes: readonly { oldPriceMinor: bigint; newPriceMinor: bigint; createdAt: Date }[],
  rules: ListingRules,
  now: Date,
): number | null {
  const last = changes.at(-1);
  if (!last || last.newPriceMinor >= last.oldPriceMinor) return null;
  if (now.getTime() - last.createdAt.getTime() > rules.priceDropBadgeDays * DAY_MS) return null;
  return Number(last.oldPriceMinor);
}
