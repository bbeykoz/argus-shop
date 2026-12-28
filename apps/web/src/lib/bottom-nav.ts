export const BOTTOM_NAV_ITEMS = ['home', 'search', 'post', 'messages', 'account'] as const;
export type BottomNavItem = (typeof BOTTOM_NAV_ITEMS)[number];

const PREFIXES: readonly (readonly [string, BottomNavItem])[] = [
  ['/explore', 'home'],
  ['/search', 'search'],
  ['/post-listing', 'post'],
  ['/messages', 'messages'],
  ['/account', 'account'],
  ['/login', 'account'],
  ['/register', 'account'],
];

/** Sayfanın alt menüdeki karşılığı (dilden bağımsız iç yol); menüde olmayan sayfada `null`. */
export function activeBottomNav(pathname: string): BottomNavItem | null {
  if (pathname === '/') return 'home';
  return (
    PREFIXES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.[1] ??
    null
  );
}
