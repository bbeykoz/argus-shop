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
  | 'reports'
  | 'messageReports'
  | 'reviews'
  | 'questions'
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
  | 'stores'
  | 'ads'
  | 'settings'
  | 'legal'
  | 'auditLog';

interface NavItem {
  readonly key: NavKey;
  readonly role: StaffRole | readonly StaffRole[];
  readonly path: string;
}

/** Menü: her bölüm bir role bağlıdır; personel yalnızca rolünün bölümlerini görür. */
export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'users', role: USER_VIEW_ROLES, path: '/users' },
  { key: 'catalog', role: 'CATALOG_ADMIN', path: '/catalog' },
  { key: 'moderation', role: 'MODERATOR', path: '/moderation' },
  { key: 'reports', role: 'MODERATOR', path: '/reports' },
  { key: 'messageReports', role: 'MODERATOR', path: '/message-reports' },
  { key: 'reviews', role: 'MODERATOR', path: '/reviews' },
  { key: 'questions', role: 'MODERATOR', path: '/questions' },
  { key: 'penaltyAppeals', role: 'MODERATOR', path: '/penalty-appeals' },
  { key: 'dsaNotices', role: 'MODERATOR', path: '/dsa-notices' },
  { key: 'transparency', role: 'MODERATOR', path: '/transparency' },
  { key: 'mediation', role: 'SUPPORT', path: '/mediation' },
  { key: 'support', role: 'SUPPORT', path: '/support' },
  { key: 'disputes', role: 'ARBITER', path: '/disputes' },
  { key: 'risk', role: 'RISK', path: '/risk' },
  { key: 'phishing', role: 'RISK', path: '/phishing' },
  { key: 'businessReviews', role: 'RISK', path: '/business-reviews' },
  { key: 'analytics', role: 'FINANCE', path: '/analytics' },
  { key: 'finance', role: 'FINANCE', path: '/finance' },
  { key: 'withdrawals', role: 'FINANCE', path: '/withdrawals' },
  { key: 'paymentCommands', role: 'FINANCE', path: '/payment-commands' },
  { key: 'reconciliation', role: 'FINANCE', path: '/reconciliation' },
  { key: 'financeReports', role: 'FINANCE', path: '/finance-reports' },
  { key: 'invoices', role: 'FINANCE', path: '/invoices' },
  { key: 'promotions', role: 'FINANCE', path: '/promotions' },
  { key: 'stores', role: 'FINANCE', path: '/stores' },
  { key: 'ads', role: 'ADMIN', path: '/ads' },
  { key: 'rules', role: 'ADMIN', path: '/rules' },
  { key: 'fees', role: 'ADMIN', path: '/fees' },
  { key: 'settings', role: 'ADMIN', path: '/settings' },
  { key: 'legal', role: 'ADMIN', path: '/legal' },
  { key: 'auditLog', role: 'ADMIN', path: '/audit-log' },
];

export function navFor(staff: Staff): readonly NavItem[] {
  return NAV_ITEMS.filter((item) => hasRole(staff, item.role));
}
