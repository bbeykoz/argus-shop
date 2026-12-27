import { categoryLook } from '@argus/config';
import { cn } from '@argus/ui';
import { Link } from '../../i18n/navigation';
import { tileSpans, type TileSpan } from '../../lib/category-tiles';
import { tintStyle } from './category-icon';
import { Glyph } from './glyph';

export interface CategoryTile {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  /** Panelde yazılan simge; yapılandırmada tanımlı kategoride kullanılmaz. */
  readonly icon?: string | null;
  /** Kökten bu kategoriye adres parçaları. */
  readonly path: readonly string[];
  /** Biçimlenmiş ilan sayısı (ör. "164 ilan"). */
  readonly count: string;
  /** Büyük karoda görünen alt kategoriler. */
  readonly children?: readonly {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  }[];
}

const SPANS: Readonly<Record<TileSpan, string>> = {
  6: 'col-span-full',
  3: 'col-span-full lg:col-span-3',
  2: 'col-span-2',
  1: '',
};
/** Büyük karoda en çok bu kadar alt kategori; telefonda ilk dördü. */
const CHILDREN = 7;

/**
 * Renkli kategori karoları (görsel 1): kategorinin rengi, büyük simgesi ve ilan sayısı. İlk iki
 * karo büyüktür ve alt kategorilerini de gösterir. `even`: hepsi aynı boyda, dört sütun.
 */
export function CategoryTiles({
  items,
  testId,
  even = false,
}: {
  readonly items: readonly CategoryTile[];
  readonly testId: string;
  readonly even?: boolean;
}) {
  const spans = even ? items.map((): TileSpan => 1) : tileSpans(items.length);
  return (
    <ul
      className={cn(
        'grid grid-flow-dense gap-3',
        even ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6',
      )}
      data-testid={testId}
    >
      {items.map((item, index) => {
        const span = spans[index]!;
        const look = categoryLook(item.key, item.icon);
        const large = span >= 3;
        const children = large ? (item.children ?? []).slice(0, CHILDREN) : [];
        return (
          <li
            key={item.id}
            style={tintStyle(look.tint)}
            className={cn(
              'category-face category-tile group flex flex-col justify-end gap-2.5 overflow-hidden rounded-2xl p-4 text-white',
              large ? 'min-h-44 sm:p-5' : 'min-h-36',
              SPANS[span],
            )}
          >
            <Glyph
              name={look.icon}
              strokeWidth={1.5}
              className={cn(
                'category-tile-glyph pointer-events-none absolute',
                large ? 'right-4 top-3 size-20 sm:size-24' : 'right-3 top-3 size-12',
              )}
            />
            <span className={cn('flex flex-col gap-0.5', large && 'pr-20 sm:pr-28')}>
              {/* Karonun tamamı kategori bağlantısıdır; alt kategoriler onun üstünde durur. */}
              <Link
                href={{ pathname: '/[...path]', params: { path: [...item.path] } }}
                className={cn(
                  'hyphens-auto text-balance break-words font-extrabold leading-tight outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-4 focus-visible:after:ring-inset focus-visible:after:ring-white',
                  large ? 'text-2xl sm:text-3xl' : 'text-[0.9375rem] sm:text-base',
                )}
              >
                {item.name}
              </Link>
              <span className="text-xs font-semibold tabular-nums">{item.count}</span>
            </span>
            {children.length > 0 ? (
              <ul className="relative z-10 flex flex-wrap gap-1.5 sm:pr-28">
                {children.map((child) => (
                  <li key={child.id} className="max-sm:[&:nth-child(n+5)]:hidden">
                    <Link
                      href={{
                        pathname: '/[...path]',
                        params: { path: [...item.path, child.slug] },
                      }}
                      prefetch={false}
                      className="block rounded-full bg-black/35 px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-black/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none"
                    >
                      {child.name}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
