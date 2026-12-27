import type { Locale } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '../../i18n/navigation';
import { hasAd } from '../../lib/ads';
import { arrangeGames, digitalTypeIcon, type GameTile } from '../../lib/games';
import type { CategoryNode } from '../../lib/listing-api';
import type { PageAds } from '../../server/ads';
import { AdArea, AdPopupArea } from '../ads/ad-area';
import { Glyph } from '../world/glyph';
import { GameFilter, GameSearch, GameWallEmpty } from './game-filter';
import { GamePoster } from './game-poster';
import { MorphLink, MorphScope, MorphSource } from '../transition/morph';
import { TiltArea } from './tilt-area';

/** Başlığın yanında süzülen afiş sayısı. */
const FLOATING = 5;
/** Sponsorlu afiş popülerlerin arasında bu sıradan sonra gelir. */
const SPONSORED_AFTER = 3;

type T = Awaited<ReturnType<typeof getTranslations<'web.games'>>>;

const hrefOf = (root: CategoryNode, value: string) => ({
  pathname: '/[...path]' as const,
  params: { path: [root.slug, value] },
});

function Tile({
  game,
  root,
  locale,
  t,
  eager,
}: {
  readonly game: GameTile;
  readonly root: CategoryNode;
  readonly locale: Locale;
  readonly t: T;
  readonly eager?: boolean;
}) {
  const badge = game.isNew ? t('new') : null;
  return (
    <MorphScope kind="game" id={game.value}>
      <MorphLink href={hrefOf(root, game.value)} prefetch={false} className="game-tile group">
        <span className="relative block">
          <MorphSource>
            <GamePoster game={game} locale={locale} eager={eager ?? false} />
          </MorphSource>
          {badge ? <span className="game-badge">{badge}</span> : null}
        </span>
        <span className="flex min-w-0 flex-col gap-0.5 px-0.5">
          <span className="truncate text-sm font-semibold group-hover:text-primary">
            {game.name}
          </span>
          {game.count === null ? null : (
            <span className="truncate text-xs text-muted-foreground">
              {t('count', { count: game.count })}
              {game.categories.length > 0 ? ` · ${game.categories.slice(0, 2).join(', ')}` : ''}
            </span>
          )}
        </span>
      </MorphLink>
    </MorphScope>
  );
}

/** Dijital türler: simgeli, sayılı şerit. */
function TypeStrip({
  root,
  counts,
  label,
  t,
}: {
  readonly root: CategoryNode;
  readonly counts: ReadonlyMap<string, number>;
  readonly label: string;
  readonly t: T;
}) {
  return (
    <nav aria-label={label} data-testid="world-strip">
      <ul className="game-types flex gap-2 overflow-x-auto pb-2">
        {root.children.map((child) => (
          <li key={child.id} className="shrink-0">
            <Link
              href={{ pathname: '/[...path]', params: { path: [root.slug, child.slug] } }}
              prefetch={false}
              className="flex items-center gap-3 rounded-2xl border border-border bg-card/80 py-2.5 pl-3 pr-4 transition hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className="grid size-9 place-items-center rounded-xl bg-muted text-primary">
                <Glyph name={digitalTypeIcon(child.key)} className="size-5" />
              </span>
              <span className="flex flex-col whitespace-nowrap">
                <span className="text-sm font-semibold">{child.name}</span>
                <span className="text-xs text-muted-foreground">
                  {t('count', { count: counts.get(child.id) ?? 0 })}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Oyun dünyasının girişi, Tüm Oyunlar (giydirme e1, ADR-0106): başlık ve arama, süzülen afişler,
 * tür şeridi, popüler oyunlar, harf çubuğu ve bütün oyunların afiş duvarı. Her oyun sunucuda
 * çizilen bir bağlantıdır; süzgeç ve eğilme üstüne eklenir.
 */
export async function GamesWorld({
  root,
  games,
  typeCounts,
  ads,
  ticker,
  locale,
  searchAction,
  title,
  tagline,
  stripLabel,
}: {
  readonly root: CategoryNode;
  readonly games: readonly GameTile[];
  readonly typeCounts: ReadonlyMap<string, number>;
  readonly ads: PageAds;
  /** "Son teslimatlar" bandı (giydirme e2). */
  readonly ticker: ReactNode;
  readonly locale: Locale;
  readonly searchAction: string;
  readonly title: string;
  readonly tagline: string;
  readonly stripLabel: string;
}) {
  const t = await getTranslations('web.games');
  const { popular, all, letters } = arrangeGames(games);
  const sponsored = <AdArea ads={ads} slot="GAMES_SPONSORED" className="game-sponsored" />;
  const hasSponsored = hasAd(ads, 'GAMES_SPONSORED');
  return (
    <>
      <TiltArea className="games-world">
        <GameFilter games={all.map(({ value, name }) => ({ value, name }))}>
          <div className="mx-auto flex max-w-7xl flex-col gap-10 px-4 pb-4 pt-8">
            <header className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <h1
                    className="text-4xl font-black tracking-tight sm:text-5xl"
                    data-testid="world-title"
                  >
                    {title}
                  </h1>
                  <p className="max-w-xl text-lg text-muted-foreground">{tagline}</p>
                </div>
                <GameSearch action={searchAction} categoryId={root.id} total={games.length} />
              </div>
              {popular.length > 0 ? (
                <ul className="game-fan" data-testid="game-fan">
                  {popular.slice(0, FLOATING).map((game) => (
                    <li key={game.value}>
                      <MorphScope kind="game" id={game.value}>
                        <MorphLink
                          href={hrefOf(root, game.value)}
                          prefetch={false}
                          aria-label={game.name}
                          className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                        >
                          <MorphSource>
                            <GamePoster game={game} locale={locale} eager />
                          </MorphSource>
                        </MorphLink>
                      </MorphScope>
                    </li>
                  ))}
                </ul>
              ) : null}
            </header>

            {ticker}
            <TypeStrip root={root} counts={typeCounts} label={stripLabel} t={t} />

            {popular.length > 0 ? (
              <section
                aria-labelledby="games-popular"
                className="flex flex-col gap-4"
                data-hide-filtering=""
              >
                <h2 id="games-popular" className="text-2xl font-bold">
                  {t('popular')}
                </h2>
                <ul className="game-wall game-wall-large" data-testid="games-popular">
                  {popular.slice(0, SPONSORED_AFTER).map((game) => (
                    <li key={game.value}>
                      <Tile game={game} root={root} locale={locale} t={t} />
                    </li>
                  ))}
                  {hasSponsored ? <li>{sponsored}</li> : null}
                  {popular.slice(SPONSORED_AFTER).map((game) => (
                    <li key={game.value}>
                      <Tile game={game} root={root} locale={locale} t={t} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section aria-labelledby="games-all" className="flex flex-col gap-4">
              <div className="flex flex-col gap-3">
                <h2 id="games-all" className="text-2xl font-bold">
                  {t('all')}
                </h2>
                <nav aria-label={t('letters')} data-hide-filtering="">
                  <ul className="flex flex-wrap gap-1.5" data-testid="game-letters">
                    {letters.map(({ letter, value }) => (
                      <li key={letter}>
                        <a
                          href={`#oyun-${value}`}
                          className="grid size-9 place-items-center rounded-lg border border-border bg-card/80 text-sm font-bold text-muted-foreground transition hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          {letter}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              </div>
              <ul className="game-wall" data-testid="game-wall">
                {all.map((game) => (
                  <li key={game.value} id={`oyun-${game.value}`} data-game={game.value}>
                    <Tile game={game} root={root} locale={locale} t={t} />
                  </li>
                ))}
              </ul>
              <GameWallEmpty action={searchAction} categoryId={root.id} total={games.length} />
            </section>
          </div>
        </GameFilter>
      </TiltArea>
      {/* Eğilme alanının dışında: içindeki sabit öğe sayfaya göre konumlanamaz. */}
      <AdPopupArea ads={ads} />
    </>
  );
}
