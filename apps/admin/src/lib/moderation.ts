import type { Currency, ListingStatus, Locale } from '@argus/types';

/** Moderasyon, şikâyet ve kural uçlarının yanıt tipleri (ADR-0012, ADR-0014, ADR-0016). */

export interface MoneyView {
  readonly amountMinor: number;
  readonly currency: Currency;
}

export type FlagSource = 'TEXT' | 'PHOTO_TEXT' | 'DUPLICATE_PHOTO' | 'REPORT';

export interface QueueItem {
  readonly id: string;
  readonly title: string;
  readonly status: ListingStatus;
  readonly price: MoneyView | null;
  readonly category: { readonly id: string; readonly name: string | null };
  readonly cover: string | null;
  readonly updatedAt: string;
  readonly sellerId: string;
  readonly openFlags: number;
  readonly flags: readonly { readonly source: FlagSource; readonly code: string }[];
}

export interface ReviewQueue {
  readonly items: readonly QueueItem[];
  readonly nextCursor: string | null;
}

export type ModerationPhoto =
  | {
      readonly id: string;
      readonly status: 'READY';
      readonly thumb: string;
      readonly medium: string;
      readonly large: string;
      readonly failReason: null;
    }
  | {
      readonly id: string;
      readonly status: 'PROCESSING' | 'FAILED';
      readonly failReason: string | null;
    };

export interface ModerationFlag {
  readonly id: string;
  readonly source: FlagSource;
  readonly code: string;
  readonly field: string | null;
  readonly photoId: string | null;
  readonly ruleId: string | null;
  readonly relatedListingId: string | null;
  readonly excerpt: string | null;
  readonly resolution: 'APPROVED' | 'REJECTED' | null;
  readonly resolvedAt: string | null;
  readonly createdAt: string;
}

export interface ModerationEvent {
  readonly fromStatus: ListingStatus | null;
  readonly toStatus: ListingStatus;
  readonly actorId: string | null;
  readonly reason: string | null;
  readonly createdAt: string;
}

export interface ModerationListing {
  readonly id: string;
  readonly slug: string;
  readonly status: ListingStatus;
  readonly title: string;
  readonly description: string;
  readonly originalLocale: Locale;
  readonly category: {
    readonly id: string;
    readonly path: readonly { readonly id: string; readonly name: string }[];
  };
  readonly attributes: readonly {
    readonly key: string;
    readonly name: string;
    readonly unit: string | null;
    readonly value: string | number | boolean | readonly string[];
    readonly label: string | null;
  }[];
  readonly price: MoneyView | null;
  readonly location: {
    readonly path: readonly { readonly id: string; readonly name: string }[];
    readonly neighborhood: string | null;
  } | null;
  readonly seller: {
    readonly id: string;
    readonly displayName: string;
    readonly trustScore: number;
    readonly memberSince: string;
  };
  readonly photos: readonly ModerationPhoto[];
  readonly sellerId: string;
  readonly openFlags: number;
  readonly rejectCode: string | null;
  readonly rejectReason: string | null;
  readonly flags: readonly ModerationFlag[];
  readonly events: readonly ModerationEvent[];
}

export type ReportReason =
  | 'PROHIBITED'
  | 'FRAUD'
  | 'WRONG_CATEGORY'
  | 'DUPLICATE'
  | 'OFFENSIVE'
  | 'IP_INFRINGEMENT'
  | 'OTHER';
export type ReportStatus = 'OPEN' | 'ACTIONED' | 'DISMISSED';

export interface ReportQueueItem {
  readonly listing: {
    readonly id: string;
    readonly title: string;
    readonly status: ListingStatus;
    readonly price: MoneyView | null;
    readonly cover: string | null;
  };
  readonly sellerId: string;
  readonly openFlags: number;
  readonly openReports: number;
  readonly lastReportedAt: string | null;
  readonly reasons: Partial<Record<ReportReason, number>>;
}

export interface ReportQueue {
  readonly items: readonly ReportQueueItem[];
  readonly nextPage: number | null;
}

export interface ListingReport {
  readonly id: string;
  readonly reporterId: string;
  readonly reason: ReportReason;
  readonly note: string | null;
  readonly status: ReportStatus;
  readonly handledById: string | null;
  readonly handledAt: string | null;
  readonly createdAt: string;
}

export const RULE_ACTIONS = ['BLOCK', 'REVIEW'] as const;
export type RuleAction = (typeof RULE_ACTIONS)[number];
export const RULE_REASONS = [
  'WEAPONS',
  'DRUGS',
  'PRESCRIPTION_DRUGS',
  'FAKE_DOCUMENTS',
  'COUNTERFEIT',
  'PROTECTED_ANIMALS',
  'ALCOHOL',
  'HUMAN_ORGANS',
  'GAMBLING',
  'OTHER',
] as const;
export type RuleReason = (typeof RULE_REASONS)[number];

export interface ModerationRule {
  readonly id: string;
  readonly term: string;
  readonly locale: Locale | null;
  readonly wholeWord: boolean;
  readonly action: RuleAction;
  readonly reason: RuleReason;
  readonly active: boolean;
  readonly updatedAt: string;
}

export interface RuleList {
  readonly items: readonly ModerationRule[];
  readonly nextCursor: string | null;
}

export interface RuleTestResult {
  readonly contacts: readonly string[];
  readonly terms: readonly {
    readonly ruleId: string;
    readonly action: RuleAction;
    readonly reason: RuleReason;
    readonly excerpt: string;
  }[];
}

export const REJECT_CODES = [
  'PROHIBITED_ITEM',
  'CONTACT_INFO',
  'MISLEADING',
  'WRONG_CATEGORY',
  'DUPLICATE',
  'PHOTO_POLICY',
  'PRICE',
  'OTHER',
] as const;

/** Bayrak kodunun çeviri anahtarı: yasaklı içerik nedenleri ortak, diğerleri panelde. */
export function flagCodeKey(code: string): string {
  return (RULE_REASONS as readonly string[]).includes(code)
    ? `moderation.reasons.${code}`
    : `admin.moderation.flagCodes.${code}`;
}

/** Olayı kimin yaptığı: satıcı, personel veya sistem (otomatik moderasyon, süre dolumu). */
export function actorKind(actorId: string | null, sellerId: string): 'seller' | 'staff' | 'system' {
  if (!actorId) return 'system';
  return actorId === sellerId ? 'seller' : 'staff';
}

/** Şikâyet nedenleri, en çok olandan aza. */
export function sortedReasons(
  reasons: Partial<Record<ReportReason, number>>,
): [ReportReason, number][] {
  return (Object.entries(reasons) as [ReportReason, number][])
    .filter(([, count]) => count > 0)
    .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Kuyruk süzgeci: adres değeri → API değeri. */
export function flaggedFilter(value: unknown): 'true' | 'false' | undefined {
  return value === 'true' || value === 'false' ? value : undefined;
}

/** Kural formu → API gövdesi. */
export function ruleBody(form: FormData, mode: 'create' | 'update'): Record<string, unknown> {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value.trim() : '';
  };
  const locale = text('locale');
  return {
    term: text('term'),
    locale: locale || null,
    wholeWord: form.get('wholeWord') === 'on',
    action: text('action'),
    reason: text('reason'),
    ...(mode === 'update' ? { active: form.get('active') === 'on' } : {}),
  };
}

/** Kural listesi süzgeci: boş değerler gönderilmez. */
export function ruleQuery(params: Readonly<Record<string, string | string[] | undefined>>): string {
  const query = new URLSearchParams();
  for (const key of ['q', 'reason', 'action', 'active', 'cursor']) {
    const value = params[key];
    if (typeof value === 'string' && value.trim()) query.set(key, value.trim());
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}
