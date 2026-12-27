import type { Locale } from '@argus/types';
import type { getTranslations } from 'next-intl/server';
import type { GameTile as Game } from '../../lib/games';
import { MorphLink, MorphScope, MorphSource } from '../transition/morph';
import { GamePoster } from './game-poster';

/** Afişli oyun bağlantısı: adı, ilan sayısı ve türleri (Tüm Oyunlar duvarı, kategori rayı). */
export function GameTile({
  game,
  path,
  locale,
  t,
  eager,
}: {
  readonly game: Game;
  /** Oyunun sayfası: kök kategori ve varsa tür, sonunda oyunun değeri. */
  readonly path: readonly string[];
  readonly locale: Locale;
  readonly t: Awaited<ReturnType<typeof getTranslations<'web.games'>>>;
  readonly eager?: boolean;
}) {
  const badge = game.isNew ? t('new') : null;
  return (
    <MorphScope kind="game" id={game.value}>
      <MorphLink
        href={{ pathname: '/[...path]', params: { path: [...path] } }}
        prefetch={false}
        className="game-tile group"
      >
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
