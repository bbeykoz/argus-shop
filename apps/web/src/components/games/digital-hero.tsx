import { categoryLook } from '@argus/config';
import type { Locale } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { GameTile as Game } from '../../lib/games';
import { CategoryIcon } from '../world/category-icon';
import { GameTile } from './game-tile';

/** İlk afişler ekran açılırken görünür. */
const EAGER = 4;

/**
 * Oyun seçilmemiş dijital kategorinin girişi (görsel 2, ADR-0112): büyük simge ve ad, türün
 * oyunlarının afişleri. Afiş, oyunun bu türdeki sayfasına götürür.
 */
export async function DigitalHero({
  breadcrumb,
  categoryKey,
  title,
  games,
  locale,
}: {
  readonly breadcrumb: ReactNode;
  readonly categoryKey: string;
  readonly title: string;
  readonly games: readonly { readonly game: Game; readonly path: readonly string[] }[];
  readonly locale: Locale;
}) {
  const t = await getTranslations('web.games');
  return (
    <header className="flex flex-col gap-6" data-testid="digital-hero">
      {breadcrumb}
      <div className="flex items-center gap-4 sm:gap-6">
        <CategoryIcon
          {...categoryLook(categoryKey)}
          className="size-16 rounded-2xl sm:size-24 sm:rounded-3xl"
        />
        <h1
          className="min-w-0 text-3xl font-black tracking-tight [overflow-wrap:anywhere] sm:text-5xl"
          data-testid="category-title"
        >
          {title}
        </h1>
      </div>
      {games.length > 0 ? (
        <section aria-labelledby="digital-games" className="flex flex-col gap-3">
          <h2 id="digital-games" className="text-lg font-bold">
            {t('popular')}
          </h2>
          <ul className="game-rail" data-testid="digital-games">
            {games.map(({ game, path }, index) => (
              <li key={game.value}>
                <GameTile
                  game={game}
                  path={path}
                  locale={locale}
                  t={t}
                  {...(index < EAGER ? { eager: true } : {})}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </header>
  );
}
