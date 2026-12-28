import type { Currency, ListingStatus, Locale, Market } from '@argus/types';

/** Moderasyon, şikâyet ve kural uçlarının yanıt tipleri (ADR-0012, ADR-0014, ADR-0016). */

export interface MoneyView {
  readonly amountMinor: number;
  readonly currency: Currency;
}

export type FlagSource = 'TEXT' | 'PHOTO_TEXT' | 'DUPLICATE_PHOTO' | 'REPORT' | 'FRAUD';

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

/** İlan videosu: ilandan ayrı onaylanır (rakip 3b, ADR-0123). */
export interface ModerationVideo {
  readonly id: string;
  readonly status: 'PROCESSING' | 'PENDING_REVIEW' | 'READY' | 'REJECTED' | 'FAILED';
  readonly rejectCode: string | null;
  readonly rejectNote: string | null;
  readonly media: {
    readonly url: string;
    readonly poster: string;
    readonly width: number;
    readonly height: number;
    readonly durationMs: number;
  } | null;
  /** Videodan eşit aralıklı kareler (süreli adres). */
  readonly frames: readonly string[];
}

export interface VideoQueue {
  readonly items: readonly {
    readonly listing: {
      readonly id: string;
      readonly title: string;
      readonly status: ListingStatus;
    };
    readonly updatedAt: string;
    readonly video: ModerationVideo;
  }[];
  readonly hasMore: boolean;
}

/** Onaylanabilir: işlenmiş ve karar bekliyor. Yayındaki video da sonradan kaldırılabilir. */
export const videoDecisions = (status: ModerationVideo['status']) => ({
  approve: status === 'PENDING_REVIEW',
  reject: status === 'PENDING_REVIEW' || status === 'READY',
});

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
  readonly video: ModerationVideo | null;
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

/**
 * Dolandırıcılık skoru işaretinin özeti (`75: SHARED_DEVICE, ANONYMOUS_IP`, ADR-0047): skor ve
 * sinyal kodları. Biçim tutmazsa null (ham metin gösterilir).
 */
export function parseFraudExcerpt(
  excerpt: string,
): { readonly score: number; readonly codes: readonly string[] } | null {
  const match = /^(\d{1,3}): ([A-Z_]+(?:, [A-Z_]+)*)$/.exec(excerpt);
  if (!match) return null;
  return { score: Number(match[1]), codes: match[2]!.split(', ') };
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

// --- Mesaj şikâyetleri (Faz 4f, ADR-0029) ------------------------------------------------------

export type MessageReportReason =
  'FRAUD' | 'SPAM' | 'HARASSMENT' | 'OFF_PLATFORM_PAYMENT' | 'OTHER';
export type MessageReportStatus = 'OPEN' | 'ACTIONED' | 'DISMISSED';
export type ConversationSide = 'BUYER' | 'SELLER';

export interface MessageReportQueueItem {
  readonly id: string;
  readonly reason: MessageReportReason;
  readonly note: string | null;
  readonly reporterSide: ConversationSide;
  readonly hasMessage: boolean;
  readonly listingTitle: string | null;
  readonly crossMarket: boolean;
  readonly createdAt: string;
}

export interface MessageReportQueue {
  readonly items: readonly MessageReportQueueItem[];
  readonly nextPage: number | null;
}

export interface MessageParty {
  readonly id: string;
  readonly market: Market;
  readonly displayName: string;
  readonly available: boolean;
}

export interface ReportedMessage {
  readonly id: string;
  readonly kind: 'TEXT' | 'PHOTO' | 'OFFER' | 'SYSTEM';
  readonly side: ConversationSide | null;
  /** Şikâyet edenin iletisi. */
  readonly fromMe: boolean;
  readonly body: string | null;
  readonly offer: { readonly amount: MoneyView; readonly status: string } | null;
  readonly systemCode: string | null;
  readonly warnings: readonly string[];
  readonly photo: { readonly thumb: string; readonly full: string } | null;
  readonly redacted: boolean;
  readonly createdAt: string;
}

export interface MessageReportDetail {
  readonly id: string;
  readonly reason: MessageReportReason;
  readonly note: string | null;
  readonly status: MessageReportStatus;
  readonly reporterSide: ConversationSide;
  readonly reportedMessageId: string | null;
  readonly handledAt: string | null;
  readonly createdAt: string;
  readonly listing: {
    readonly id: string;
    readonly title: string;
    readonly status: ListingStatus;
  } | null;
  readonly seller: MessageParty;
  readonly buyer: MessageParty;
  readonly messages: readonly ReportedMessage[];
}

/** Görünen ad; silinmiş hesapta `null` (sayfa "Silinmiş kullanıcı" yazar). */
export function partyName(party: MessageParty): string | null {
  return party.available && party.displayName ? party.displayName : null;
}
