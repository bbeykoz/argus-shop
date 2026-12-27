import { categoryLook } from '@argus/config';
import type { Locale } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import type { GamePage } from '../../server/game-page';
import { CategoryIcon } from '../world/category-icon';
import { Glyph } from '../world/glyph';
import { MorphTarget } from '../transition/morph';
import { DeliveryTicker } from './delivery-ticker';
import { GamePoster } from './game-poster';

/** Oyunun türleri: simgeli, sayılı karolar; açık olan tür işaretlidir. */
function TypeTiles({ page, label, all }: { page: GamePage; label: string; all: string }) {
  const tiles = [
    {
      id: 'all',
      name: all,
      look: categoryLook('digital'),
      count: page.total,
      href: page.allHref,
      active: page.type === null,
    },
    ...page.tiles.map((tile) => ({
      id: tile.id,
      name: tile.name,
      look: categoryLook(tile.key),
      count: tile.count,
      href: tile.href,
      active: page.type?.id === tile.id,
    })),
  ];
  return (
    <nav aria-label={label} data-testid="game-tiles">
      <ul className="game-hub-tiles">
        {tiles.map((tile) => (
          <li key={tile.id}>
            <a
              href={tile.href}
              aria-current={tile.active ? 'page' : undefined}
              className="game-hub-tile"
            >
              <CategoryIcon {...tile.look} className="size-10 rounded-xl" />
              <span className="text-sm font-bold leading-tight">{tile.name}</span>
              <span className="text-xs tabular-nums opacity-75">{tile.count}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function TrustBox({
  icon,
  title,
  text,
}: {
  readonly icon: string;
  readonly title: string;
  readonly text: string;
}) {
  return (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-trust/15 text-trust">
        <Glyph name={icon} className="size-5" strokeWidth={2} />
      </span>
      <span className="flex flex-col">
        <span className="text-sm font-bold">{title}</span>
        <span className="text-xs text-muted-foreground">{text}</span>
      </span>
    </>
  );
}

const BOX =
  'flex items-center gap-3 rounded-2xl border border-border bg-card/70 p-3 backdrop-blur transition hover:border-trust/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/**
 * Oyun sayfasının girişi (giydirme e2, ADR-0107): afiş, ad, açıklama, oyunun içinde arama, sayılı
 * tür karoları, güven kutuları ve son teslimatlar. Afişin kendisi bulanık olarak zemine yayılır.
 */
export async function GameHub({ page, locale }: { page: GamePage; locale: Locale }) {
  const [t, tSearch] = await Promise.all([
    getTranslations('web.games.page'),
    getTranslations('web'),
  ]);
  const { game, type, within } = page;
  const named = within ? `${game.name} ${within}` : game.name;
  // Oyun, tür, sunucu; sonuncusu bu sayfadır.
  const crumbs = [
    { name: game.name, href: page.allHref },
    ...(type ? [{ name: type.name, href: type.href }] : []),
    ...(within ? [{ name: within, href: null }] : []),
  ];
  return (
    <header className="game-hub" data-testid="game-hub">
      <div aria-hidden className="game-hub-back">
        <GamePoster game={game} locale={locale} eager />
      </div>
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 pb-2 pt-8">
        <nav aria-label={tSearch('search.breadcrumb')} className="text-sm text-muted-foreground">
          <ol className="flex flex-wrap gap-1">
            <li>
              <a href={page.rootHref} className="hover:underline">
                {page.rootName}
              </a>
            </li>
            {crumbs.map(({ name, href }, index) => {
              const here = index === crumbs.length - 1;
              return (
                <li key={index} className="flex gap-1" aria-current={here ? 'page' : undefined}>
                  <span aria-hidden>›</span>
                  {here || !href ? (
                    name
                  ) : (
                    <a href={href} className="hover:underline">
                      {name}
                    </a>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-end gap-5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-8">
          <MorphTarget kind="game" id={game.value}>
            <GamePoster game={game} locale={locale} eager className="game-hub-poster" />
          </MorphTarget>
          <div className="flex min-w-0 flex-col gap-3">
            <h1
              className="text-3xl font-black tracking-tight [overflow-wrap:anywhere] sm:text-5xl"
              data-testid="category-title"
            >
              {type ? t('typeTitle', { game: named, type: type.name }) : named}
            </h1>
            {/* Sayı oyunun tamamınındır: sunucu sayfasında yazılmaz. */}
            {page.total === null || within ? null : (
              <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
                {t('description', { game: game.name, count: page.total })}
              </p>
            )}
            <form
              action={page.search.action}
              role="search"
              className="hidden max-w-xl sm:flex"
              data-testid="game-listing-search"
            >
              <SearchFields page={page} label={t('search', { game: game.name })} />
            </form>
          </div>
        </div>
        <form action={page.search.action} role="search" className="flex sm:hidden">
          <SearchFields page={page} label={t('search', { game: game.name })} />
        </form>

        <TypeTiles page={page} label={t('types')} all={t('allTypes')} />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Link href="/safe-shopping" className={BOX}>
            <TrustBox icon="shield" title={t('safeTitle')} text={t('safeText')} />
          </Link>
          {page.instantCount > 0 ? (
            <a href={page.instantHref} className={BOX} data-testid="game-instant">
              <TrustBox
                icon="bolt"
                title={t('instantTitle')}
                text={t('instantText', { count: page.instantCount })}
              />
            </a>
          ) : null}
        </div>
        <DeliveryTicker items={page.deliveries} />
      </div>
    </header>
  );
}

function SearchFields({ page, label }: { page: GamePage; label: string }) {
  return (
    <div className="game-search flex h-12 w-full items-center rounded-2xl border border-input bg-card/90 pl-4 pr-1.5 shadow-lg backdrop-blur focus-within:ring-2 focus-within:ring-ring">
      {page.search.hidden.map(([name, value]) => (
        <input key={`${name}=${value}`} type="hidden" name={name} value={value} />
      ))}
      <input
        name="q"
        type="search"
        maxLength={100}
        defaultValue={page.search.q}
        placeholder={label}
        aria-label={label}
        className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground sm:text-base"
      />
      <button
        type="submit"
        aria-label={label}
        className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Glyph name="search" className="size-5" strokeWidth={2.25} />
      </button>
    </div>
  );
}
