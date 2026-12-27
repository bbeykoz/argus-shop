import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { CSSProperties, ReactNode } from 'react';
import type { SearchState } from '../../lib/search-url';
import { storeChips, type StoreChipKey } from '../../lib/store-card';

type ShortcutId = StoreChipKey | 'bestSellers' | 'popular' | 'fresh';

const TINT: Record<ShortcutId, string> = {
  priceDrop: '#f43f5e',
  bestSellers: '#f59e0b',
  popular: '#ec4899',
  fresh: '#8b5cf6',
  freeShipping: '#d97706',
  fast: '#0ea5e9',
  topRated: '#eab308',
  safePay: '#10b981',
};

/** Kendi çizimlerimiz: 64×64 alanda iki tonlu dolu şekiller. */
const ART: Record<ShortcutId, ReactNode> = {
  priceDrop: (
    <>
      <path d="M23 8h18v22h11L32 56 12 30h11z" fill="#fb7185" />
      <path d="M32 8h9v22h11L32 56z" fill="#e11d48" />
      <g stroke="#fff" strokeWidth={3} strokeLinecap="round" fill="none">
        <path d="M37.5 18.5l-11 15" />
        <circle cx={27} cy={20.5} r={2.6} />
        <circle cx={37} cy={31.5} r={2.6} />
      </g>
    </>
  ),
  bestSellers: (
    <>
      <path
        d="M18 14H9c0 10 4 15 11 16M46 14h9c0 10-4 15-11 16"
        stroke="#fbbf24"
        strokeWidth={4}
        fill="none"
      />
      <path d="M17 9h30v14c0 10-6 17-15 17S17 33 17 23z" fill="#fcd34d" />
      <path d="M32 9h15v14c0 10-6 17-15 17z" fill="#f59e0b" />
      <path d="M28 39h8v8h-8z" fill="#d97706" />
      <path d="M20 47h24a2 2 0 0 1 2 2v6H18v-6a2 2 0 0 1 2-2z" fill="#92400e" />
      <path
        d="M32 14l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"
        fill="#fff"
      />
    </>
  ),
  popular: (
    <>
      <path
        d="M32 54C14 42 8 33 8 23.5 8 15.5 14 10 20.8 10 25.5 10 29.8 12.5 32 16.5 34.2 12.5 38.5 10 43.2 10 50 10 56 15.5 56 23.5 56 33 50 42 32 54z"
        fill="#f472b6"
      />
      <path
        d="M32 54V16.5C34.2 12.5 38.5 10 43.2 10 50 10 56 15.5 56 23.5 56 33 50 42 32 54z"
        fill="#db2777"
      />
      <path
        d="M15.5 24c0-4 2.5-7 6-7.5"
        stroke="#fff"
        strokeWidth={3.5}
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  fresh: (
    <>
      <path d="M12 22h26v30a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3z" fill="#fb923c" />
      <path
        d="M18 27v-7a7 7 0 0 1 14 0v7"
        stroke="#7c2d12"
        strokeWidth={3}
        strokeLinecap="round"
        fill="none"
      />
      <path d="M31 31h21v21a3 3 0 0 1-3 3H34a3 3 0 0 1-3-3z" fill="#a78bfa" />
      <path
        d="M36 36v-4a5.5 5.5 0 0 1 11 0v4"
        stroke="#4c1d95"
        strokeWidth={3}
        strokeLinecap="round"
        fill="none"
      />
      <path d="M48 7l1.9 5.1L55 14l-5.1 1.9L48 21l-1.9-5.1L41 14l5.1-1.9z" fill="#fde047" />
    </>
  ),
  freeShipping: (
    <>
      <path d="M32 8l22 10-22 10L10 18z" fill="#fcd9a5" />
      <path d="M10 18l22 10v28L10 45z" fill="#e0a45c" />
      <path d="M54 18L32 28v28l22-11z" fill="#b97a35" />
      <path d="M21 13l22 10v9l-5 2.3V25.5L16 15.3z" fill="#fff" fillOpacity={0.85} />
    </>
  ),
  fast: (
    <>
      <path d="M4 22h9M2 30h9M5 38h6" stroke="#7dd3fc" strokeWidth={3} strokeLinecap="round" />
      <path d="M15 16h23a2 2 0 0 1 2 2v26H15z" fill="#38bdf8" />
      <path d="M40 25h9l9 9v10H40z" fill="#0369a1" />
      <path d="M44 29h4l5 5h-9z" fill="#e0f2fe" />
      <path d="M29 19l-7 11h5l-2 9 8-12h-5z" fill="#fff" />
      <g fill="#1e293b" stroke="#e2e8f0" strokeWidth={2.5}>
        <circle cx={24} cy={46} r={5} />
        <circle cx={48} cy={46} r={5} />
      </g>
    </>
  ),
  topRated: (
    <>
      <path
        d="M32 7l7.7 15.7 17.3 2.5-12.5 12.2 2.9 17.2L32 46.5 16.6 54.6l2.9-17.2L7 25.2l17.3-2.5z"
        fill="#fde047"
      />
      <path d="M32 7l7.7 15.7 17.3 2.5-12.5 12.2 2.9 17.2L32 46.5z" fill="#eab308" />
      <path
        d="M22 28l6-.900 2.6-5.4"
        stroke="#fff"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </>
  ),
  safePay: (
    <>
      <path d="M32 7l21 8v16c0 12.5-8.5 21-21 26C19.5 52 11 43.5 11 31V15z" fill="#34d399" />
      <path d="M32 7l21 8v16c0 12.5-8.5 21-21 26z" fill="#059669" />
      <path
        d="M22 32l7.5 7.5L43 25"
        stroke="#fff"
        strokeWidth={5}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </>
  ),
};

/**
 * Mağazalar sayfasının yuvarlak kısayolları (görsel 4, trendyol düzeni): raflar ve hızlı filtreler.
 * Arama sayfasında aynı filtreler çip olarak kalır (`StoreChips`): orada açılıp kapanırlar.
 */
export async function StoreShortcuts({
  state,
  hrefFor,
}: {
  readonly state: SearchState;
  readonly hrefFor: (state: SearchState) => string;
}) {
  const t = await getTranslations('web');
  const chips = new Map(storeChips(state).map((chip) => [chip.key, chip.next]));
  const chip = (id: StoreChipKey) => ({
    id,
    name: t(`storefront.chips.${id}`),
    href: hrefFor(chips.get(id)!),
  });
  const items: { readonly id: ShortcutId; readonly name: string; readonly href: string }[] = [
    chip('priceDrop'),
    {
      id: 'bestSellers',
      name: t('storefront.bestSellers'),
      href: hrefFor({ ...state, sort: 'bestselling' }),
    },
    { id: 'popular', name: t('storefront.popular'), href: hrefFor({ ...state, sort: 'popular' }) },
    { id: 'fresh', name: t('departments.fresh'), href: hrefFor({ ...state, sort: 'newest' }) },
    chip('freeShipping'),
    chip('fast'),
    chip('topRated'),
    chip('safePay'),
  ];
  return (
    <nav aria-label={t('storefront.chips.label')} data-testid="store-chips">
      <ul className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 py-2 [scrollbar-width:none] lg:mx-0 lg:grid lg:grid-cols-8 lg:px-0">
        {items.map((item) => (
          <li key={item.id} className="w-24 shrink-0 snap-start lg:w-auto">
            <a
              href={item.href}
              style={{ '--shortcut-tint': TINT[item.id] } as CSSProperties}
              className="group flex flex-col items-center gap-2.5 rounded-2xl p-1 text-center text-[0.8125rem] font-semibold leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid={`store-chip-${item.id}`}
            >
              <span
                aria-hidden
                className={cn(
                  'store-shortcut grid size-[5.25rem] place-items-center rounded-full transition duration-300',
                  'motion-safe:group-hover:-translate-y-1 motion-reduce:transition-none lg:size-28',
                )}
              >
                <svg
                  viewBox="0 0 64 64"
                  className="size-[56%] drop-shadow-lg transition-transform duration-300 motion-safe:group-hover:scale-110 motion-reduce:transition-none"
                >
                  {ART[item.id]}
                </svg>
              </span>
              <span className="w-full hyphens-auto break-words group-hover:text-accent">
                {item.name}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
