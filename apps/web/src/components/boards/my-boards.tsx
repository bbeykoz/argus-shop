import { getMarketConfig } from '@argus/config';
import { formatPrice } from '@argus/i18n';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import type { MyBoard } from '../../lib/boards';
import type { ListingCard } from '../../lib/listing-api';
import { pageContext } from '../../server/context';
import { BoardPicker } from './board-create';
import { DeleteBoardButton } from './delete-board-button';

/**
 * Favoriler sayfasındaki "Birlikte seçelim" bölümü (ADR-0143): favorilerden seçerek oylama açma ve
 * süren oylamalar. Seçecek iki ilan ve süren oylama yoksa görünmez.
 */
export async function MyBoards({
  boards,
  listings,
}: {
  readonly boards: readonly MyBoard[];
  readonly listings: readonly ListingCard[];
}) {
  const { market, locale, date } = await pageContext();
  const config = getMarketConfig(market).boards;
  if (!config.enabled || (boards.length === 0 && listings.length < 2)) return null;
  const t = await getTranslations('web.boards');
  return (
    <section
      aria-labelledby="boards-title"
      className="auth-panel flex flex-col gap-4 rounded-2xl p-5 text-white"
      data-testid="my-boards"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
          <h2 id="boards-title" className="text-xl font-black leading-tight">
            {t('title')}
          </h2>
          <p className="text-sm text-white/80">{t('promo')}</p>
        </div>
        {listings.length > 1 ? (
          <BoardPicker
            max={config.maxItems}
            options={listings.map((listing) => ({
              id: listing.id,
              title: listing.title,
              cover: listing.cover,
              price: listing.price ? formatPrice(listing.price, locale) : null,
            }))}
          />
        ) : null}
      </div>
      {boards.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {boards.map((board) => (
            <li
              key={board.token}
              className="flex items-center gap-3 rounded-xl bg-white/10 px-4 py-2.5"
              data-testid="my-board"
            >
              <Link
                href={{ pathname: '/choose-together/[token]', params: { token: board.token } }}
                className="min-w-0 flex-1 hover:underline"
              >
                <span className="block truncate font-semibold">
                  {board.title ?? t('untitled', { date: date(board.createdAt) })}
                </span>
                <span className="block text-xs text-white/80">
                  {t('summary', { items: board.items, voters: board.voters })}
                </span>
              </Link>
              <DeleteBoardButton token={board.token} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
