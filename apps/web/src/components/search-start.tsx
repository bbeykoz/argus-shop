'use client';

import { formatPrice } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { Avatar } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from '../i18n/navigation';
import {
  discountPercent,
  RECENT_SEARCHES_KEY,
  START_PRODUCTS,
  addSearch,
  parseSearches,
  type SearchStart as StartData,
  type StartListing,
  type StartScope,
} from '../lib/search-start';
import { TrendSearches } from './trend-searches';
import { VerifiedTick } from './store/verified-tick';
import { Glyph } from './world/glyph';

/** Sayfa başına bir istek: panel yeniden açılınca aynı yanıt kullanılır. Hata saklanmaz. */
const loaded = new Map<string, Promise<StartData>>();

function load(scope: StartScope, locale: string): Promise<StartData> {
  const key = `${scope}|${locale}`;
  const known = loaded.get(key);
  if (known) return known;
  const query = new URLSearchParams({ scope, locale });
  const request = fetch(`/api/suggest/start?${query.toString()}`).then((response) => {
    if (!response.ok) throw new Error(String(response.status));
    return response.json() as Promise<StartData>;
  });
  request.catch(() => loaded.delete(key));
  loaded.set(key, request);
  return request;
}

/** Aranan metni bu tarayıcıdaki son aramalara ekler; sunucuya gitmez. */
export function rememberSearch(text: string): void {
  try {
    const list = parseSearches(localStorage.getItem(RECENT_SEARCHES_KEY));
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(addSearch(list, text)));
  } catch {
    // Depolama kapalı veya dolu: liste tutulmaz.
  }
}

const TITLE = 'text-xs font-semibold uppercase tracking-wide text-muted-foreground';
const ROW =
  'flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring';

function ListingRow({
  listing,
  locale,
  onPick,
}: {
  readonly listing: StartListing;
  readonly locale: Locale;
  readonly onPick: () => void;
}) {
  const t = useTranslations('web.nav.start');
  const percent = discountPercent(listing);
  return (
    <Link
      href={{
        pathname: '/listing/[slug]',
        params: { slug: listingSlugParam(listing.slug, listing.id) },
      }}
      onClick={onPick}
      className={ROW}
      data-testid="search-start-listing"
    >
      {listing.cover ? (
        // Depodaki küçük görsel.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={listing.cover}
          alt=""
          width={56}
          height={56}
          loading="lazy"
          className="size-14 shrink-0 rounded-md bg-muted object-cover"
        />
      ) : (
        <span aria-hidden className="size-14 shrink-0 rounded-md bg-muted" />
      )}
      <span className="flex min-w-0 flex-1 flex-col text-sm">
        <span className="truncate font-medium">{listing.title}</span>
        <span className="flex flex-wrap items-baseline gap-x-2">
          {listing.price ? (
            <span className="font-bold tabular-nums">{formatPrice(listing.price, locale)}</span>
          ) : null}
          {percent !== null && listing.previousPrice ? (
            <s className="text-xs tabular-nums text-muted-foreground">
              <span className="sr-only">{t('before')} </span>
              {formatPrice(listing.previousPrice, locale)}
            </s>
          ) : null}
          {percent === null && listing.place ? (
            <span className="truncate text-xs text-muted-foreground">{listing.place}</span>
          ) : null}
        </span>
      </span>
      {percent !== null ? (
        <span className="shrink-0 rounded-md bg-danger px-1.5 py-0.5 text-xs font-bold tabular-nums text-danger-foreground">
          {t('discount', { percent })}
        </span>
      ) : null}
    </Link>
  );
}

function Column({
  title,
  testId,
  children,
}: {
  readonly title: string;
  readonly testId: string;
  readonly children: ReactNode;
}) {
  return (
    <section aria-label={title} className="min-w-0" data-testid={testId}>
      <h3 className={`${TITLE} px-2 pb-1`}>{title}</h3>
      {children}
    </section>
  );
}

/** İskelet: yanıt gelene kadar panelin yeri belli olur. */
function Waiting() {
  return (
    <div aria-hidden className="grid gap-2 sm:grid-cols-2">
      {Array.from({ length: START_PRODUCTS }, (_, i) => (
        <div key={i} className="h-16 rounded-lg bg-muted motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

/**
 * Boş arama kutusunun paneli (ADR-0110): son aramalar ve kapsamın önerileri. Başlıkta mağazalar,
 * önerilen ve fiyatı düşen ürünler; ana sayfada birkaç kategoriden gerçek ilanlar.
 */
export function SearchStart({
  id,
  scope,
  onPick,
  onForget,
  className,
}: {
  readonly id: string;
  readonly scope: StartScope;
  readonly onPick: () => void;
  /** "Temizle" kendi düğmesini de kaldırır: odak kaybolmasın diye kutuya döner. */
  readonly onForget: () => void;
  readonly className: string;
}) {
  const t = useTranslations('web.nav.start');
  const locale = useLocale() as Locale;
  const [data, setData] = useState<StartData | 'waiting' | 'failed'>('waiting');
  const [recent, setRecent] = useState<readonly string[]>(() => {
    try {
      return parseSearches(localStorage.getItem(RECENT_SEARCHES_KEY));
    } catch {
      return [];
    }
  });
  useEffect(() => {
    let live = true;
    load(scope, locale).then(
      (value) => live && setData(value),
      () => live && setData('failed'),
    );
    return () => {
      live = false;
    };
  }, [scope, locale]);

  const forget = () => {
    setRecent([]);
    onForget();
    try {
      localStorage.removeItem(RECENT_SEARCHES_KEY);
    } catch {
      // Depolama kapalıysa silinecek bir şey de yoktur.
    }
  };
  const ready = typeof data === 'object' ? data : null;
  const trends = ready?.trends ?? [];
  const empty =
    ready !== null &&
    trends.length === 0 &&
    (ready.scope === 'store'
      ? ready.stores.length + ready.popular.length + ready.drops.length === 0
      : ready.topics.length === 0);
  // Gösterecek bir şey yoksa boş kutu açılmaz.
  if (recent.length === 0 && (data === 'failed' || empty)) return null;

  return (
    <div
      id={id}
      role="group"
      aria-label={t('label')}
      className={`search-start ${className}`}
      // Basınca odak kutuda kalır: panel, tıklama tamamlanmadan kapanmaz (Safari bağlantıya odaklanmaz).
      onMouseDown={(event) => event.preventDefault()}
      data-testid="search-start"
    >
      {recent.length > 0 ? (
        <section aria-label={t('recent')} data-testid="search-start-recent">
          <div className="flex items-center justify-between gap-2 px-2">
            <h3 className={TITLE}>{t('recent')}</h3>
            <button
              type="button"
              onClick={forget}
              className="rounded px-1 text-xs text-muted-foreground underline-offset-2 hover:underline"
            >
              {t('forget')}
            </button>
          </div>
          <ul className="flex flex-wrap gap-2 px-2 pt-2">
            {recent.map((q) => (
              <li key={q} className="max-w-full">
                <Link
                  href={{ pathname: '/search', query: { q } }}
                  onClick={onPick}
                  className="block truncate rounded-full border border-border px-3 py-1 text-sm hover:border-primary"
                >
                  {q}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {data === 'waiting' ? <Waiting /> : null}
      <TrendSearches title={t('trends')} items={trends} onPick={onPick} className="px-2" />
      {ready?.scope === 'store' ? (
        <>
          {ready.stores.length > 0 ? (
            <Column title={t('stores')} testId="search-start-stores">
              <ul className="flex gap-1 overflow-x-auto pb-1">
                {ready.stores.map((store) => (
                  <li key={store.slug} className="w-20 shrink-0">
                    <Link
                      href={{ pathname: '/store/[slug]', params: { slug: store.slug } }}
                      onClick={onPick}
                      className="flex flex-col items-center gap-1 rounded-lg p-2 text-center text-xs hover:bg-muted"
                    >
                      <Avatar name={store.name} src={store.logoUrl} size={44} decorative />
                      <span className="flex w-full items-center justify-center gap-0.5">
                        <span className="truncate">{store.name}</span>
                        {store.verified ? <VerifiedTick label={t('verified')} /> : null}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Column>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            {ready.popular.length > 0 ? (
              <Column title={t('popular')} testId="search-start-popular">
                {ready.popular.map((listing) => (
                  <ListingRow key={listing.id} listing={listing} locale={locale} onPick={onPick} />
                ))}
              </Column>
            ) : null}
            {ready.drops.length > 0 ? (
              <Column title={t('drops')} testId="search-start-drops">
                {ready.drops.map((listing) => (
                  <ListingRow key={listing.id} listing={listing} locale={locale} onPick={onPick} />
                ))}
              </Column>
            ) : null}
          </div>
        </>
      ) : null}
      {ready?.scope === 'general' && ready.topics.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {ready.topics.map((topic) => (
            <section
              key={topic.id}
              aria-label={topic.name}
              className="min-w-0"
              data-testid="search-start-topic"
            >
              <Link
                href={{ pathname: '/[...path]', params: { path: [...topic.path] } }}
                onClick={onPick}
                className="flex items-center gap-2 rounded-lg px-2 py-1 font-semibold hover:bg-muted"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Glyph name={topic.icon} className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate">{topic.name}</span>
                <span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
                  {t('all', { count: topic.count })}
                </span>
              </Link>
              {topic.listings.map((listing) => (
                <ListingRow key={listing.id} listing={listing} locale={locale} onPick={onPick} />
              ))}
            </section>
          ))}
        </div>
      ) : null}
    </div>
  );
}
