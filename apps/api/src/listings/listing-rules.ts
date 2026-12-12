import {
  depositBounds,
  isDepositCategory,
  type DepositConfig,
  type ListingRules,
} from '@argus/config';
import { money, type Currency } from '@argus/types';
import {
  allowedDelivery,
  deliveryRequired,
  EDITABLE_STATUSES,
  safePaymentAllowed,
  type DeliveryOption,
  type ListingStatus,
  type ListingType,
} from '@argus/types';
import type { FieldIssue } from '../common/app.exception.js';

export {
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  NEIGHBORHOOD_MAX,
  TITLE_MAX,
  TITLE_MIN,
  placeRequired,
  priceRequired,
  type DeliveryOption,
  type ListingStatus,
} from '@argus/types';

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

/** İçeriği düzenlenebilen durumlar (`@argus/types`, web ile ortak). */
export const EDITABLE: readonly ListingStatus[] = EDITABLE_STATUSES;
/** Bu durumlarda kayıt tam doğrulanır (yayındaki ilan eksik alanla kalamaz). */
export const COMPLETE_REQUIRED: readonly ListingStatus[] = ['PENDING_REVIEW', 'ACTIVE', 'PASSIVE'];
/** Bulunduğu markette herkese görünen durumlar. */
export const PUBLIC_STATUSES: readonly ListingStatus[] = ['ACTIVE', 'RESERVED', 'SOLD'];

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
 * Teslimat ve Güvenli Öde kuralları ilan tipine göre (`@argus/types`, web sihirbazıyla ortak):
 * dijital → yalnızca dijital teslim; fiziksel ürün → elden ve/veya kargo; diğerleri dijital
 * olamaz. Güvenli Öde (Faz 5) fiziksel ürün, araç ve dijitalde.
 */
export function deliveryIssues(
  type: ListingType,
  delivery: readonly DeliveryOption[],
  safePayment: boolean,
): FieldIssue[] {
  const issues: FieldIssue[] = [];
  const allowed = allowedDelivery(type);
  if (delivery.some((option) => !allowed.includes(option))) {
    issues.push({ field: 'delivery', code: 'invalid_value' });
  } else if (deliveryRequired(type) && delivery.length === 0) {
    issues.push({ field: 'delivery', code: type === 'DIGITAL' ? 'invalid_value' : 'too_small' });
  }
  if (safePayment && !safePaymentAllowed(type)) {
    issues.push({ field: 'safePayment', code: 'invalid_value' });
  }
  return issues;
}

/** Kapora kontrolü için ilanın alanları. */
export interface DepositFacts {
  readonly categoryKeys: readonly string[];
  readonly priceMinor: bigint | null;
  readonly currency: string;
  readonly safePayment: boolean;
  readonly depositMinor: bigint | null;
}

/**
 * Kapora kuralları (Faz 8h, ADR-0060): kapora yalnızca kapora kategorilerinde, Güvenli Öde
 * seçiliyken ve zorunludur; tutar fiyata göre market sınırları içinde olur.
 */
export function depositIssues(deposit: DepositConfig, facts: DepositFacts): FieldIssue[] {
  const field = 'depositMinor';
  if (!isDepositCategory(deposit, facts.categoryKeys) || !facts.safePayment) {
    return facts.depositMinor === null ? [] : [{ field, code: 'invalid_value' }];
  }
  if (facts.depositMinor === null) return [{ field, code: 'invalid_type' }];
  if (facts.priceMinor === null || facts.priceMinor <= 0n) return [];
  const bounds = depositBounds(
    deposit,
    money(Number(facts.priceMinor), facts.currency as Currency),
  );
  if (!bounds) return [{ field: 'safePayment', code: 'invalid_value' }];
  const amount = Number(facts.depositMinor);
  if (amount < bounds.minMinor) return [{ field, code: 'too_small' }];
  if (amount > bounds.maxMinor) return [{ field, code: 'too_big' }];
  return [];
}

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
