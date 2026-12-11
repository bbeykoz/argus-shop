import { isMarket, type Locale, type Market } from '@argus/types';

export type StaffRole = 'MODERATOR' | 'CATALOG_ADMIN' | 'ADMIN' | 'SUPPORT' | 'ARBITER' | 'RISK';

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

/** ADMIN her rolün yetkisine sahiptir (API'deki StaffGuard ile aynı kural, ADR-0010). */
export function hasRole(staff: Staff, role: StaffRole): boolean {
  return staff.staffRoles.includes('ADMIN') || staff.staffRoles.includes(role);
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
  | 'penaltyAppeals'
  | 'dsaNotices'
  | 'mediation'
  | 'disputes'
  | 'risk'
  | 'phishing'
  | 'rules'
  | 'fees';

interface NavItem {
  readonly key: NavKey;
  readonly role: StaffRole;
  readonly path: string;
}

/** Menü: her bölüm bir role bağlıdır; personel yalnızca rolünün bölümlerini görür. */
export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'catalog', role: 'CATALOG_ADMIN', path: '/catalog' },
  { key: 'moderation', role: 'MODERATOR', path: '/moderation' },
  { key: 'reports', role: 'MODERATOR', path: '/reports' },
  { key: 'messageReports', role: 'MODERATOR', path: '/message-reports' },
  { key: 'penaltyAppeals', role: 'MODERATOR', path: '/penalty-appeals' },
  { key: 'dsaNotices', role: 'MODERATOR', path: '/dsa-notices' },
  { key: 'mediation', role: 'SUPPORT', path: '/mediation' },
  { key: 'disputes', role: 'ARBITER', path: '/disputes' },
  { key: 'risk', role: 'RISK', path: '/risk' },
  { key: 'phishing', role: 'RISK', path: '/phishing' },
  { key: 'rules', role: 'ADMIN', path: '/rules' },
  { key: 'fees', role: 'ADMIN', path: '/fees' },
];

export function navFor(staff: Staff): readonly NavItem[] {
  return NAV_ITEMS.filter((item) => hasRole(staff, item.role));
}
