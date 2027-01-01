'use client';

import { formatPrice } from '@argus/i18n/client';
import { listingSlugParam, type Locale } from '@argus/types';
import { Badge, Button, buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useRef, type ReactNode } from 'react';
import { Link } from '../../i18n/navigation';
import { bestCells, COMPARE_MAX, compareColumns, type CompareItem } from '../../lib/compare';
import { cellText } from '../../lib/table-cells';
import { AskFriendsButton } from '../boards/board-create';
import { useCompare } from './use-compare';

/** Sütun dışı satırların anahtarları (`bestCells` fiyatı `price` adıyla döndürür). */
const PRICE = 'price';
const PLACE = 'place';

/**
 * Karşılaştırma tepsisi (giydirme b1): seçilen ilanlar ekranın altında küçük resimlerle durur;
 * "Karşılaştır" yan yana tabloyu açar. Satırlar fiyat, kategori sütunları ve yer; her satırda
 * yönü olan değerin en iyisi yeşil rozetle işaretlenir.
 */
export function CompareTray({
  market,
  locale,
}: {
  readonly market: string;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.compare');
  const { items, toggle, clear } = useCompare(market);
  const dialog = useRef<HTMLDialogElement>(null);
  if (items.length === 0) return null;
  const columns = compareColumns(items);
  const best = bestCells(items, columns);
  const missing = <span className="text-muted-foreground">–</span>;
  const cell = (key: string, item: CompareItem, content: ReactNode) => (
    <td
      key={item.id}
      className="p-3 align-top"
      data-best={best[key] === item.id ? 'true' : undefined}
    >
      <span className="inline-flex flex-wrap items-center gap-1.5">
        {content}
        {best[key] === item.id ? (
          <Badge tone="trust" data-testid="compare-best">
            {t('best')}
          </Badge>
        ) : null}
      </span>
    </td>
  );
  return (
    <>
      {/* Sabit tepsi sayfanın sonunu örtmesin. */}
      <div aria-hidden className="h-20" />
      <aside
        aria-label={t('tray')}
        className="compare-tray fixed inset-x-0 bottom-3 z-30 mx-auto flex w-[min(40rem,calc(100vw-1.5rem))] items-center gap-2 sm:gap-3 rounded-2xl border border-border bg-card-solid/95 p-2 shadow-2xl shadow-black/40 backdrop-blur"
        data-testid="compare-tray"
      >
        {items.length >= COMPARE_MAX ? (
          // Dokunmatikte de görünür: dolu listede kapalı kutuların nedeni.
          <p
            className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-card-solid px-3 py-1 text-[11px] text-muted-foreground shadow"
            data-testid="compare-full"
          >
            {t('full', { max: COMPARE_MAX })}
          </p>
        ) : null}
        <ul className="flex min-w-0 flex-1 gap-1.5 sm:gap-2">
          {items.map((item) => (
            <li key={item.id} className="relative">
              {item.cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.cover}
                  alt={item.title}
                  width={64}
                  height={48}
                  className="aspect-[4/3] w-12 rounded-md object-cover sm:w-16"
                />
              ) : (
                <span className="flex aspect-[4/3] w-12 items-center sm:w-16 overflow-hidden rounded-md bg-muted p-1 text-[10px] leading-tight">
                  {item.title}
                </span>
              )}
              <button
                type="button"
                onClick={() => toggle(item)}
                aria-label={t('remove', { title: item.title })}
                className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-card-solid text-xs leading-none hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        {items.length < 2 ? (
          <p className="hidden text-xs text-muted-foreground sm:block">{t('hint')}</p>
        ) : null}
        <Button type="button" variant="ghost" size="sm" onClick={clear} className="max-sm:hidden">
          {t('clear')}
        </Button>
        <Button
          type="button"
          variant="info"
          size="sm"
          disabled={items.length < 2}
          onClick={() => dialog.current?.showModal()}
          data-testid="compare-open"
        >
          {t('open', { count: items.length })}
        </Button>
      </aside>
      <dialog
        ref={dialog}
        aria-labelledby="compare-title"
        className="m-auto w-[min(60rem,calc(100vw-1.5rem))] rounded-2xl border border-border bg-card-solid p-0 text-foreground backdrop:bg-black/60"
        data-testid="compare-dialog"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border p-4">
          <h2 id="compare-title" className="text-lg font-semibold">
            {t('title')}
          </h2>
          <Button type="button" variant="ghost" size="sm" onClick={() => dialog.current?.close()}>
            {t('close')}
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full table-fixed text-sm">
            <thead>
              <tr>
                <td className="w-32 p-3" />
                {items.map((item) => (
                  <th key={item.id} scope="col" className="p-3 text-left align-top font-medium">
                    <Link
                      href={{
                        pathname: '/listing/[slug]',
                        params: { slug: listingSlugParam(item.slug, item.id) },
                      }}
                      className="group flex flex-col gap-2"
                    >
                      {item.cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.cover}
                          alt=""
                          width={320}
                          height={240}
                          className="aspect-[4/3] w-full rounded-lg object-cover"
                        />
                      ) : (
                        <span aria-hidden className="aspect-[4/3] w-full rounded-lg bg-muted" />
                      )}
                      <span className="line-clamp-2 group-hover:underline">{item.title}</span>
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="[&>tr:nth-child(odd)]:bg-muted/40">
              <tr>
                <th scope="row" className="p-3 text-left text-xs font-medium text-muted-foreground">
                  {t('price')}
                </th>
                {items.map((item) =>
                  cell(
                    PRICE,
                    item,
                    item.price ? (
                      <span className="font-bold text-price">
                        {formatPrice(item.price, locale)}
                      </span>
                    ) : (
                      missing
                    ),
                  ),
                )}
              </tr>
              {columns.map((column) => (
                <tr key={column.key}>
                  <th
                    scope="row"
                    className="p-3 text-left text-xs font-medium text-muted-foreground"
                  >
                    {column.name}
                  </th>
                  {items.map((item) =>
                    cell(
                      column.key,
                      item,
                      <span className="tabular-nums">
                        {cellText(item.summary[column.key], column, locale) ?? missing}
                      </span>,
                    ),
                  )}
                </tr>
              ))}
              <tr>
                <th scope="row" className="p-3 text-left text-xs font-medium text-muted-foreground">
                  {t('place')}
                </th>
                {items.map((item) =>
                  cell(PLACE, item, item.place.length > 0 ? item.place.join(', ') : missing),
                )}
              </tr>
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border p-3">
          <AskFriendsButton variant="info" listingIds={items.map((item) => item.id)} />
          <button
            type="button"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
            onClick={() => dialog.current?.close()}
          >
            {t('close')}
          </button>
        </div>
      </dialog>
    </>
  );
}
