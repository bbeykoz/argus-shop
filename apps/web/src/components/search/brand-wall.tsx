'use client';

import type { Market } from '@argus/types';
import { cn, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import type { PickerItem } from '../../lib/chain-picker';
import { matchesOption } from '../../lib/option-search';

/** Kapalıyken görünen karo sayısı. */
const VISIBLE = 18;
/** İlanı olan bundan azsa sıra, katalogdaki ilansız seçeneklerle bu sayıya tamamlanır. */
const FILL = 6;
/** Bu sayıdan az seçenekte arama kutusu gerekmez. */
const SEARCHABLE = 12;

/**
 * Marka duvarı (giydirme b3): plaka görünümlü, yazıyla çizilmiş karolar ve ilan sayıları. Marka
 * seçilince yerini seriler, sonra modeller alır. Her karo düz bağlantıdır; arama ve "tümünü
 * göster" betikle çalışır.
 */
export function BrandWall({
  name,
  items,
  plate,
}: {
  /** Seçilecek alanın adı (Marka, Seri, Model). */
  readonly name: string;
  readonly items: readonly PickerItem[];
  /** Plaka şeridindeki ülke; marka dışındaki adımlarda şerit yok. */
  readonly plate: Market | null;
}) {
  const t = useTranslations('web.search.picker');
  const titleId = useId();
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const found = items.filter((item) => matchesOption(item, query));
  const open = all || query.trim() !== '';
  // İlanı olanlar başta sıralı gelir; ilansızlar sonuçları aşağı itmesin diye tek sırada kalır.
  const listed = items.filter((item) => item.count > 0).length;
  const closed = Math.min(VISIBLE, Math.max(FILL, listed));
  const shown = open ? found : items.slice(0, closed);

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4"
      data-testid="brand-wall"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={titleId} className="text-lg font-bold">
          {t('title', { name })}
        </h2>
        {items.length > SEARCHABLE ? (
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('search', { name })}
            aria-label={t('search', { name })}
            className="w-full sm:w-64"
            data-testid="brand-search"
          />
        ) : null}
      </div>
      {shown.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">{t('none', { query })}</p>
      ) : (
        <ul
          className={cn(
            'grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6',
            open && 'max-h-96 overflow-y-auto pr-1',
          )}
        >
          {shown.map((item) => (
            <li key={item.value}>
              <a
                href={item.href}
                className={cn(
                  'group flex h-14 overflow-hidden rounded-lg border-2 border-input bg-muted transition-[transform,background-color,color,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-foreground hover:bg-foreground hover:text-background hover:shadow-lg hover:shadow-black/40 focus-visible:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transform-none motion-reduce:transition-none',
                  item.count === 0 && 'opacity-60 hover:opacity-100',
                )}
                data-testid={`pick-${item.value}`}
              >
                {plate ? (
                  <span
                    aria-hidden
                    className="flex w-5 shrink-0 items-end justify-center bg-info pb-1 text-[0.625rem] font-bold text-info-foreground"
                  >
                    {plate}
                  </span>
                ) : null}
                <span className="flex min-w-0 flex-1 flex-col justify-center px-2.5">
                  <span className="truncate font-extrabold leading-tight tracking-wide">
                    {item.label}
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground group-hover:text-background/70">
                    {t('count', { count: item.count })}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {items.length > closed && query.trim() === '' ? (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="self-center rounded-full px-4 py-1.5 text-sm font-semibold text-accent hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="brand-all"
        >
          {all ? t('showLess') : t('showAll', { count: items.length })}
        </button>
      ) : null}
    </section>
  );
}
