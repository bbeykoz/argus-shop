'use client';

import { formatCount, formatMoney } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { Button, Card, cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, type CSSProperties } from 'react';
import { Link } from '../../i18n/navigation';
import {
  INDEX_KINDS,
  indexHref,
  SHADES,
  type IndexKind,
  type IndexRow,
} from '../../lib/property-index';

/** Listede ilk açılışta görünen yer sayısı: liste, yanındaki haritayla aynı boyda dursun. */
const VISIBLE = { flat: 6, tall: 9 };
const FLAT_MAP = 1.7;
/** Ad iki ekranda ayrı yere sığabilir. */
const LABELS = [
  ['narrow', 'sm:hidden'],
  ['wide', 'max-sm:hidden'],
] as const;
const px = (value: number) => ({ '--size': value }) as CSSProperties;

/**
 * Fiyat haritası ve sıralaması (ADR-0132). Dairenin rengi fiyat, büyüklüğü ilan sayısıdır. Harita
 * yalnızca görseldir: aynı bağlantılar ve sayılar klavye ve ekran okuyucu için listededir.
 */
export function IndexExplorer({
  title,
  rows,
  base,
  current,
  ground,
  aspect,
  locale,
}: {
  readonly title: string;
  readonly rows: Readonly<Record<IndexKind, readonly IndexRow[]>>;
  /** Yerlerin üstündeki adres parçaları (ülkede boş). */
  readonly base: readonly string[];
  readonly current: string | null;
  /** Zemin noktalarının çizgisi. */
  readonly ground: string;
  readonly aspect: number | null;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.propertyIndex');
  const [kind, setKind] = useState<IndexKind>(rows.sale.length > 0 ? 'sale' : 'rent');
  const [active, setActive] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const list = rows[kind];
  const visible = aspect && aspect > FLAT_MAP ? VISIBLE.flat : VISIBLE.tall;
  const shown = list.filter((row, i) => all || i < visible || row.slug === current);
  const pointed = list.find((row) => row.slug === active);
  const price = (row: IndexRow) =>
    t('perArea', { price: formatMoney(row.median, locale, { trimZeros: true }) });
  const count = (row: IndexRow) =>
    t('count', { count: row.count, shown: formatCount(row.count, locale) });
  const href = (row: IndexRow) => indexHref([...base, row.slug]);
  const point = (slug: string) => ({
    onPointerEnter: () => setActive(slug),
    onPointerLeave: () => setActive(null),
  });

  return (
    <Card className="flex flex-col gap-5 p-4 sm:p-6" data-testid="index-explorer">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold sm:text-2xl">{title}</h2>
        <div
          role="group"
          aria-label={t('kind')}
          className="inline-flex rounded-full bg-muted p-1 text-sm font-semibold"
        >
          {INDEX_KINDS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === kind}
              onClick={() => setKind(id)}
              className={cn(
                'min-h-9 rounded-full px-4 transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                id === kind ? 'bg-foreground text-background' : 'hover:bg-card',
              )}
              data-testid={`index-kind-${id}`}
            >
              {t(`kinds.${id}`)}
            </button>
          ))}
        </div>
      </div>

      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="index-empty">
          {t('noAreas')}
        </p>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
          {aspect ? (
            <div className="flex flex-col gap-3 lg:sticky lg:top-24">
              <div
                aria-hidden
                className="relative w-full"
                style={{ aspectRatio: aspect }}
                data-testid="index-map"
              >
                <svg
                  viewBox={`0 0 ${aspect * 100} 100`}
                  className="absolute inset-0 size-full text-muted-foreground/60"
                >
                  <path d={ground} className="index-ground" />
                </svg>
                {list
                  .flatMap((row) => (row.mark ? [{ row, mark: row.mark }] : []))
                  // Küçük daire büyüğün altında kalmasın.
                  .sort((a, b) => b.mark.size - a.mark.size)
                  .map(({ row, mark }) => (
                    <Link
                      key={`${kind}-${row.slug}`}
                      href={href(row)}
                      prefetch={false}
                      tabIndex={-1}
                      className="index-mark"
                      style={{ ...px(mark.size), left: `${mark.x}%`, top: `${mark.y}%` }}
                      data-shade={row.shade}
                      data-on={row.slug === active || row.slug === current || undefined}
                      {...point(row.slug)}
                    >
                      {LABELS.map(([screen, hidden]) =>
                        mark[screen] ? (
                          <span
                            key={screen}
                            className={cn('index-mark-name', hidden)}
                            data-side={mark[screen]}
                          >
                            {row.name}
                          </span>
                        ) : null,
                      )}
                    </Link>
                  ))}
                {pointed?.mark ? (
                  <div
                    className={cn(
                      'pointer-events-none absolute z-20 flex w-max -translate-x-1/2 flex-col rounded-lg border border-border bg-card-solid px-3 py-2 text-sm shadow-lg',
                      pointed.mark.y < 30 ? 'translate-y-8' : '-translate-y-[calc(100%+1.75rem)]',
                    )}
                    style={{
                      left: `${Math.min(84, Math.max(16, pointed.mark.x))}%`,
                      top: `${pointed.mark.y}%`,
                    }}
                    data-testid="index-tooltip"
                  >
                    <span className="text-muted-foreground">{pointed.name}</span>
                    <strong className="tabular-nums">{price(pointed)}</strong>
                    <span className="text-xs text-muted-foreground">{count(pointed)}</span>
                  </div>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-2">
                  {t('cheap')}
                  <span aria-hidden className="flex gap-0.5">
                    {Array.from({ length: SHADES }, (_, shade) => (
                      <span key={shade} className="index-swatch h-2.5 w-6" data-shade={shade} />
                    ))}
                  </span>
                  {t('dear')}
                </span>
                <span>{t('sizeNote')}</span>
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">{t('ranking')}</h3>
            <ol className="flex flex-col" data-testid="index-ranking">
              {shown.map((row) => (
                <li key={row.slug}>
                  <Link
                    href={href(row)}
                    prefetch={false}
                    aria-current={row.slug === current ? 'page' : undefined}
                    className={cn(
                      'flex flex-col gap-1.5 rounded-lg px-2 py-2 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring',
                      (row.slug === active || row.slug === current) && 'bg-muted',
                    )}
                    data-testid="index-row"
                    {...point(row.slug)}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate font-semibold">{row.name}</span>
                      <span className="shrink-0 font-bold tabular-nums">{price(row)}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span aria-hidden className="h-1.5 flex-1 rounded-full bg-border">
                        <span
                          className="index-swatch block h-full rounded-full"
                          style={{ width: `${row.share}%` }}
                          data-shade={row.shade}
                        />
                      </span>
                      <span className="w-20 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                        {count(row)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
            {shown.length < list.length ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAll(true)}
                data-testid="index-all"
              >
                {t('showAll', { count: list.length })}
              </Button>
            ) : null}
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t('missing')}</p>
    </Card>
  );
}
