import { isMarket, type Locale, type Market } from '@argus/types';

/** API'deki `STAFF_ROLES` ile aynı sıra (rol verme ekranı bu sırayla listeler). */
export const STAFF_ROLES = [
  'MODERATOR',
  'CATALOG_ADMIN',
  'ADMIN',
  'SUPPORT',
  'ARBITER',
  'RISK',
  'FINANCE',
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** Kullanıcı arama ve ayrıntısını görebilen roller (API `StaffUsersController`). */
export const USER_VIEW_ROLES: readonly StaffRole[] = [
  'MODERATOR',
  'SUPPORT',
  'ARBITER',
  'RISK',
  'FINANCE',
];

/** `/v1/me` yanıtının panelin kullandığı kısmı. */
export interface Staff {
  readonly id: string;
  readonly market: Market;
  readonly locale: Locale;
  readonly email: string;
  readonly displayName: string | null;
  readonly twoFactorEnabled: boolean;
  readonly staffRoles: readonly StaffRole[];
  readonly staffMarkets: readonly Market[];
}

/**
 * ADMIN her rolün yetkisine sahiptir; birden çok rol verilirse biri yeter (API'deki StaffGuard
 * ile aynı kural, ADR-0010).
 */
export function hasRole(staff: Staff, role: StaffRole | readonly StaffRole[]): boolean {
  const roles: readonly StaffRole[] = typeof role === 'string' ? [role] : role;
  return staff.staffRoles.includes('ADMIN') || roles.some((r) => staff.staffRoles.includes(r));
}

/** Panele girebilir mi: en az bir rol ve en az bir market. */
export function isStaff(staff: Staff): boolean {
  return staff.staffRoles.length > 0 && staff.staffMarkets.length > 0;
}

export function canManage(staff: Staff, market: Market): boolean {
  return staff.staffMarkets.includes(market);
}

/** Adres parçasındaki market (`tr`, `bg`); API'deki `:market` ile aynı biçim. */
export function marketFromSegment(segment: string | undefined): Market | undefined {
  const value = segment?.toUpperCase();
  return isMarket(value) ? value : undefined;
}

export function marketSegment(market: Market): string {
  return market.toLowerCase();
}

export type NavKey =
  | 'catalog'
  | 'moderation'
  | 'videos'
  | 'reports'
  | 'messageReports'
  | 'reviews'
  | 'questions'
  | 'buyRequests'
  | 'penaltyAppeals'
  | 'dsaNotices'
  | 'transparency'
  | 'mediation'
  | 'support'
  | 'disputes'
  | 'risk'
  | 'phishing'
  | 'rules'
  | 'fees'
  | 'users'
  | 'businessReviews'
  | 'analytics'
  | 'finance'
  | 'withdrawals'
  | 'paymentCommands'
  | 'reconciliation'
  | 'financeReports'
  | 'invoices'
  | 'promotions'
  | 'coupons'
  | 'stores'
  | 'ads'
  | 'newsletter'
  | 'settings'
  | 'legal'
  | 'faq'
  | 'auditLog';

/** Menü başlıkları, görünme sırasıyla (vitrin 3). */
export const NAV_GROUPS = ['content', 'care', 'people', 'money', 'revenue', 'system'] as const;
export type NavGroup = (typeof NAV_GROUPS)[number];

export interface NavItem {
  readonly key: NavKey;
  readonly role: StaffRole | readonly StaffRole[];
  readonly path: string;
  readonly group: NavGroup;
}

/** Menü: her bölüm bir role bağlıdır; personel yalnızca rolünün bölümlerini görür. */
export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'users', group: 'people', role: USER_VIEW_ROLES, path: '/users' },
  { key: 'catalog', group: 'content', role: 'CATALOG_ADMIN', path: '/catalog' },
  { key: 'moderation', group: 'content', role: 'MODERATOR', path: '/moderation' },
  { key: 'videos', group: 'content', role: 'MODERATOR', path: '/videos' },
  { key: 'reports', group: 'content', role: 'MODERATOR', path: '/reports' },
  { key: 'messageReports', group: 'content', role: 'MODERATOR', path: '/message-reports' },
  { key: 'reviews', group: 'content', role: 'MODERATOR', path: '/reviews' },
  { key: 'questions', group: 'content', role: 'MODERATOR', path: '/questions' },
  { key: 'buyRequests', group: 'content', role: 'MODERATOR', path: '/buy-requests' },
  { key: 'penaltyAppeals', group: 'content', role: 'MODERATOR', path: '/penalty-appeals' },
  { key: 'dsaNotices', group: 'content', role: 'MODERATOR', path: '/dsa-notices' },
  { key: 'transparency', group: 'content', role: 'MODERATOR', path: '/transparency' },
  { key: 'mediation', group: 'care', role: 'SUPPORT', path: '/mediation' },
  { key: 'support', group: 'care', role: 'SUPPORT', path: '/support' },
  { key: 'disputes', group: 'care', role: 'ARBITER', path: '/disputes' },
  { key: 'risk', group: 'care', role: 'RISK', path: '/risk' },
  { key: 'phishing', group: 'care', role: 'RISK', path: '/phishing' },
  { key: 'businessReviews', group: 'people', role: 'RISK', path: '/business-reviews' },
  { key: 'analytics', group: 'revenue', role: 'FINANCE', path: '/analytics' },
  { key: 'finance', group: 'money', role: 'FINANCE', path: '/finance' },
  { key: 'withdrawals', group: 'money', role: 'FINANCE', path: '/withdrawals' },
  { key: 'paymentCommands', group: 'money', role: 'FINANCE', path: '/payment-commands' },
  { key: 'reconciliation', group: 'money', role: 'FINANCE', path: '/reconciliation' },
  { key: 'financeReports', group: 'money', role: 'FINANCE', path: '/finance-reports' },
  { key: 'invoices', group: 'money', role: 'FINANCE', path: '/invoices' },
  { key: 'promotions', group: 'revenue', role: 'FINANCE', path: '/promotions' },
  { key: 'coupons', group: 'revenue', role: 'FINANCE', path: '/coupons' },
  { key: 'stores', group: 'revenue', role: 'FINANCE', path: '/stores' },
  { key: 'ads', group: 'revenue', role: 'ADMIN', path: '/ads' },
  { key: 'newsletter', group: 'revenue', role: 'ADMIN', path: '/newsletter' },
  { key: 'rules', group: 'system', role: 'ADMIN', path: '/rules' },
  { key: 'fees', group: 'system', role: 'ADMIN', path: '/fees' },
  { key: 'settings', group: 'system', role: 'ADMIN', path: '/settings' },
  { key: 'legal', group: 'system', role: 'ADMIN', path: '/legal' },
  { key: 'faq', group: 'system', role: 'ADMIN', path: '/faq' },
  { key: 'auditLog', group: 'system', role: 'ADMIN', path: '/audit-log' },
];

export function navFor(staff: Staff): readonly NavItem[] {
  return NAV_ITEMS.filter((item) => hasRole(staff, item.role));
}

/** Menü başlıklarıyla: yetkisi olmayan bölümün başlığı da görünmez. */
export function navGroups(
  staff: Staff,
): readonly { readonly group: NavGroup; readonly items: readonly NavItem[] }[] {
  const items = navFor(staff);
  return NAV_GROUPS.map((group) => ({
    group,
    items: items.filter((item) => item.group === group),
  })).filter(({ items: own }) => own.length > 0);
}
