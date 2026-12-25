import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { SearchState } from '../../lib/search-url';
import { storeChips, type StoreChipKey } from '../../lib/store-card';

const ICON: Record<StoreChipKey, string> = {
  freeShipping: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  topRated: 'M12 3l2.7 5.6 6.1.8-4.5 4.2 1.2 6.1L12 16.7l-5.5 3 1.2-6.1L3.2 9.4l6.1-.8z',
  safePay: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5',
  fast: 'M2 6h12v10H2zM14 9h4l4 4v3h-8zM6 19a2 2 0 100-4 2 2 0 000 4zM18 19a2 2 0 100-4 2 2 0 000 4z',
  priceDrop: 'M3 7l6 6 4-4 8 8M21 11v6h-6',
};
const TONE: Record<StoreChipKey, string> = {
  freeShipping: 'text-chart',
  topRated: 'text-warning-foreground',
  safePay: 'text-trust',
  fast: 'text-info-foreground',
  priceDrop: 'text-danger',
};

/**
 * Hızlı filtre çipleri (giydirme d1, trendyol deseni). Her çip bağlantıdır: süzgecini açar ya da
 * kapatır, diğer süzgeçler kalır. Betik gerekmez.
 */
export async function StoreChips({
  state,
  hrefFor,
}: {
  readonly state: SearchState;
  readonly hrefFor: (state: SearchState) => string;
}) {
  const t = await getTranslations('web.storefront.chips');
  return (
    <nav aria-label={t('label')} data-testid="store-chips">
      <ul className="flex gap-2 overflow-x-auto py-1 lg:flex-wrap">
        {storeChips(state).map((chip) => (
          <li key={chip.key}>
            <a
              href={hrefFor(chip.next)}
              aria-current={chip.active ? 'true' : undefined}
              data-testid={`store-chip-${chip.key}`}
              className={cn(
                'inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
                chip.active ? 'border-primary bg-primary/15' : 'border-border bg-card',
              )}
            >
              <svg
                aria-hidden
                viewBox="0 0 24 24"
                width={16}
                height={16}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className={TONE[chip.key]}
              >
                <path d={ICON[chip.key]} />
              </svg>
              {t(chip.key)}
              {chip.active ? <span aria-hidden>×</span> : null}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
