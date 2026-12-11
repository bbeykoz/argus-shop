import { MARKETS, type Market } from '@argus/types';
import { STAFF_ROLES, type StaffRole } from './staff';

/** Personel ve kullanıcı yönetimi (API `staff-admin` modülü görünümleri, ADR-0052). */
export const USER_STATUSES = [
  'ACTIVE',
  'RESTRICTED',
  'SUSPENDED',
  'PENDING_DELETION',
  'DELETED',
  'BANNED',
] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export interface UserSummary {
  readonly id: string;
  readonly publicId: string;
  readonly displayName: string | null;
  readonly email: string | null;
  readonly status: UserStatus;
  readonly type: 'INDIVIDUAL' | 'BUSINESS';
  readonly kycLevel: number;
  readonly staffRoles: readonly StaffRole[];
  readonly createdAt: string;
}

export interface UserPage {
  readonly items: readonly UserSummary[];
  readonly hasMore: boolean;
}

export type BusinessStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED';

export interface UserDetail {
  readonly id: string;
  readonly publicId: string;
  readonly displayName: string | null;
  readonly market: Market;
  readonly locale: string;
  readonly type: 'INDIVIDUAL' | 'BUSINESS';
  readonly status: UserStatus;
  readonly until: string | null;
  readonly kycLevel: number;
  readonly email: string | null;
  readonly emailVerified: boolean;
  readonly phone: string | null;
  readonly phoneVerified: boolean;
  readonly identityVerified: boolean;
  readonly twoFactorEnabled: boolean;
  readonly createdAt: string;
  readonly deletionScheduledFor: string | null;
  readonly staffRoles: readonly StaffRole[];
  readonly staffMarkets: readonly Market[];
  readonly business: {
    readonly status: BusinessStatus;
    readonly legalName: string;
    readonly submittedAt: string | null;
    readonly reviewedAt: string | null;
  } | null;
  readonly counts: {
    readonly listings: number;
    readonly activeListings: number;
    readonly ordersAsBuyer: number;
    readonly ordersAsSeller: number;
    readonly openDisputes: number;
    readonly penalties: number;
    readonly activePenalties: number;
  };
}

export type BusinessView = 'PENDING' | 'APPROVED' | 'REJECTED';
export const BUSINESS_VIEWS: readonly BusinessView[] = ['PENDING', 'APPROVED', 'REJECTED'];

export interface BusinessSummary {
  readonly userId: string;
  readonly legalName: string;
  readonly taxIdType: string;
  readonly city: string;
  readonly status: BusinessStatus;
  readonly documentCount: number;
  readonly submittedAt: string | null;
  readonly reviewedAt: string | null;
}

export interface BusinessDetail {
  readonly userId: string;
  readonly publicId: string;
  readonly status: BusinessStatus;
  readonly taxIdType: string;
  readonly taxId: string;
  readonly legalName: string;
  readonly taxOffice: string | null;
  readonly vatNumber: string | null;
  readonly addressLine: string;
  readonly city: string;
  readonly district: string | null;
  readonly postalCode: string | null;
  readonly invoiceEmail: string | null;
  readonly submittedAt: string | null;
  readonly reviewedAt: string | null;
  readonly reviewNote: string | null;
  readonly documents: readonly {
    readonly index: number;
    readonly type: string;
    readonly url: string;
  }[];
  readonly owner: {
    readonly displayName: string | null;
    readonly verifiedName: string | null;
    readonly identityVerified: boolean;
    readonly status: UserStatus;
    readonly kycLevel: number;
    readonly createdAt: string;
  };
}

export interface AuditEntry {
  readonly id: string;
  readonly action: string;
  readonly actorId: string | null;
  readonly actorName: string | null;
  readonly targetId: string | null;
  readonly userAgent: string | null;
  readonly metadata: unknown;
  readonly createdAt: string;
}

export interface AuditPage {
  readonly items: readonly AuditEntry[];
  readonly hasMore: boolean;
  readonly actions: readonly string[];
  readonly groups: readonly string[];
}

type Params = Readonly<Record<string, string | string[] | undefined>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUserId(value: string): boolean {
  return UUID.test(value);
}

export function businessView(value: unknown): BusinessView {
  return BUSINESS_VIEWS.find((v) => v === value) ?? 'PENDING';
}

/** Sayfa numarası (0'dan); geçersizse 0. API ile aynı üst sınır. */
export function pageOf(value: unknown): number {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
}

/** Adres sorgusu: yalnızca bilinen anahtarlar, boş değerler atılır, `page` sıfırsa yazılmaz. */
export function queryString(params: Params, keys: readonly string[]): string {
  const query = new URLSearchParams();
  for (const key of keys) {
    const value = params[key];
    if (typeof value !== 'string' || !value.trim()) continue;
    if (key === 'page' && pageOf(value) === 0) continue;
    query.set(key, value.trim());
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

export const USER_QUERY_KEYS = ['q', 'status', 'staff', 'page'] as const;
export const AUDIT_QUERY_KEYS = ['action', 'actor', 'target', 'from', 'to', 'page'] as const;

/** Rol formu: bilinen roller ve marketler; rol varken market yoksa hata. */
export function parseRolesForm(
  form: FormData,
):
  | { readonly ok: true; readonly roles: StaffRole[]; readonly markets: Market[] }
  | { readonly ok: false; readonly code: 'marketsRequired' } {
  const roles = STAFF_ROLES.filter((role) => form.getAll('roles').includes(role));
  const markets = MARKETS.filter((market) => form.getAll('markets').includes(market));
  if (roles.length > 0 && markets.length === 0) return { ok: false, code: 'marketsRequired' };
  return { ok: true, roles, markets: roles.length > 0 ? markets : [] };
}

export const REJECT_NOTE_MIN = 10;
export const REJECT_NOTE_MAX = 500;

/** Ret gerekçesi kullanıcıya gösterilir: 10–500 karakter (API ile aynı sınır). */
export function parseRejectNote(
  form: FormData,
):
  | { readonly ok: true; readonly note: string }
  | { readonly ok: false; readonly code: 'too_small' | 'too_big' } {
  const note = String(form.get('note') ?? '').trim();
  if (note.length < REJECT_NOTE_MIN) return { ok: false, code: 'too_small' };
  if (note.length > REJECT_NOTE_MAX) return { ok: false, code: 'too_big' };
  return { ok: true, note };
}

/** Denetim kaydı ek verisi: okunur, girintili JSON (boşsa null). */
export function formatMetadata(metadata: unknown): string | null {
  if (metadata === null || metadata === undefined) return null;
  if (typeof metadata === 'object' && Object.keys(metadata).length === 0) return null;
  return JSON.stringify(metadata, null, 2);
}
