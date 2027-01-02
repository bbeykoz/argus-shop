import type { NavKey } from '../lib/staff';

/** Panel menüsünün çizgi simgeleri (24×24); dış simge kütüphanesi kullanılmaz. */
const PATHS: Record<NavKey | 'home', string> = {
  home: 'M4 4h7v8H4zM13 4h7v5h-7zM13 12h7v8h-7zM4 15h7v5H4z',
  users:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6M18 14.5a6.5 6.5 0 0 1 3.5 5.5',
  catalog: 'M4 6h16M4 12h10M4 18h7M18 12v8M14 16h8',
  videos: 'M3 6h13v12H3zM16 10.5l5-3v9l-5-3M8 9.5v5l4-2.5z',
  moderation: 'M9 4h6v3H9zM9 5.5H5V20h14V5.5h-4M8.5 13.5l2.5 2.5 4.5-5',
  reports: 'M5 21V4h13l-2.5 4.5L18 13H5',
  messageReports: 'M4 5h16v11H10l-5 4v-4H4zM12 8v3.5M12 13.5h.01',
  reviews: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z',
  questions:
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 16.5h.01',
  buyRequests: 'M3.5 4.5h2.5l2.2 10h9.3l2-7H7M9.5 19.5h.01M16.5 19.5h.01',
  penaltyAppeals: 'M12 4v16M7 20h10M5 7h14M5 7l-2.5 6h5zM19 7l-2.5 6h5z',
  dsaNotices: 'M6 3h9l4 4v14H6zM15 3v4h4M12 10.5v4M12 17h.01',
  transparency:
    'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  mediation: 'M4 8h13l-3-3M20 16H7l3 3',
  support: 'M4 14v-2a8 8 0 0 1 16 0v2M4 13h3v6H4zM17 13h3v6h-3zM20 19c0 2-3 2.5-6 2.5',
  disputes: 'M13 3l6 6M10 6l6 6M14.5 4.5l-6 6M17.5 7.5l-6 6M11 10.5L3.5 18l2.5 2.5L13.5 13M13 21h8',
  risk: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM12 8.5v4M12 15.5h.01',
  phishing: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  rules:
    'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  fees: 'M6 18L18 6M7.5 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM16.5 19a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  businessReviews:
    'M4 21V8l8-4v17M12 10h8v11M2.5 21h19M7.5 10h.01M7.5 14h.01M15.5 14h.01M15.5 17.5h.01',
  analytics: 'M4 20V4M4 20h16M8 16v-4M12.5 16V8M17 16v-6',
  finance: 'M3 8l9-4.5L21 8zM5 11v6M10 11v6M14 11v6M19 11v6M3 20.5h18',
  withdrawals: 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 12h.01M18 12h.01',
  paymentCommands: 'M4 5h16v14H4zM7.5 9.5l3 2.5-3 2.5M12.5 15h4',
  reconciliation: 'M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4',
  financeReports: 'M6 3h9l4 4v14H6zM15 3v4h4M9.5 17v-3M12.5 17v-6M15.5 17v-4',
  invoices: 'M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21zM8.5 8h7M8.5 12h7',
  coupons:
    'M3 7h18v3.5a1.5 1.5 0 0 0 0 3V17H3v-3.5a1.5 1.5 0 0 0 0-3zM14 7.5v9M7 10.5h4M7 13.5h2.5',
  promotions:
    'M12 3c4 2 5 6 4 11H8C7 9 8 5 12 3zM8 11l-3 4 3 1M16 11l3 4-3 1M10.5 17.5L12 21l1.5-3.5M12 9h.01',
  stores:
    'M4 9l1.5-5h13L20 9M4 9a2.7 2.7 0 0 0 5.300 0 2.7 2.7 0 0 0 5.400 0A2.7 2.7 0 0 0 20 9M5.5 12v8h13v-8M10 20v-5h4v5',
  ads: 'M4 10v4h3l8 4.5v-13L7 10zM18 9.5a3.5 3.5 0 0 1 0 5M8 14.5l1 5h2l-.5-4',
  newsletter: 'M3 6h18v12H3zM3 7l9 6.5 9-6.5',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.7l2.100-2.100M16.600 7.400l2.100-2.100',
  faq: 'M4 4h16v12H10l-4 4v-4H4zM10 8.5a2 2 0 1 1 2.5 2c-.5.2-.5.5-.5 1M12 13.5h.01',
  legal: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7',
  auditLog: 'M12 21a9 9 0 1 0-8.5-6M3 20v-5h5M12 7.5V12l3 2',
};

export type NavIconName = keyof typeof PATHS;

export function NavIcon({
  name,
  className = 'size-5',
}: {
  readonly name: NavIconName;
  readonly className?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
