import type { Locale } from '@argus/types';
import type { CSSProperties } from 'react';
import { posterStyle, posterTitle, type GameTile } from '../../lib/games';
import scenes from './scenes.svg';

/**
 * Oyun afişi (giydirme e1, ADR-0106): panelden yüklenen görsel ya da oyunun türüne göre kendi
 * çizimimiz. Sahneler tek dosyadadır (`scenes.svg`), rengi ve kadrajı oyunun değeri belirler.
 * Afiş süstür; oyunun adını yanındaki yazı ya da bağlantının etiketi söyler. `TiltArea` içindeyse
 * fareyle eğilir ve parıltı imleci izler.
 */
export function GamePoster({
  game,
  locale,
  className = '',
  eager = false,
}: {
  readonly game: Pick<GameTile, 'value' | 'name' | 'imageUrl'>;
  readonly locale: Locale;
  readonly className?: string;
  readonly eager?: boolean;
}) {
  const { genre, vars } = posterStyle(game.value);
  const title = posterTitle(game.value, game.name, locale);
  return (
    <span
      aria-hidden="true"
      className={`game-poster ${className}`}
      style={vars as CSSProperties}
      data-poster={game.value}
    >
      {game.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- depoda 600×800 hazır WebP
        <img
          src={game.imageUrl}
          alt=""
          width={600}
          height={800}
          loading={eager ? 'eager' : 'lazy'}
          className="game-poster-image"
        />
      ) : (
        <>
          <span className="game-poster-scene">
            <svg viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" focusable="false">
              <use href={`${scenes.src}#${genre}`} />
            </svg>
          </span>
          <span className="game-poster-title" style={{ fontSize: `${title.size}cqw` }}>
            {title.text}
          </span>
        </>
      )}
      <span className="game-poster-shine" />
    </span>
  );
}
