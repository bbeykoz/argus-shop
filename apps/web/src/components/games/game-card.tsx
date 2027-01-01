import { formatNumberInput, formatPrice } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { getFormatter, getNow, getTranslations } from 'next-intl/server';
import type { CSSProperties, ReactNode } from 'react';
import { MorphLink, MorphScope, MorphSource } from '../transition/morph';
import { posterStyle } from '../../lib/games';
import type { ListingCard } from '../../lib/listing-api';
import { LevelMedal } from '../store/seller-level';
import { VerifiedTick } from '../store/verified-tick';
import { Glyph } from '../world/glyph';
import { DeliveryBadge } from './delivery-badge';
import { GamePoster } from './game-poster';

/** Süsleme karakteri: puanın anlamını ekran okuyucu metni taşır. */
const STAR = '★';
const OTHER = 'other';
const NARROW = 'narrow';

/**
 * Oyun ilanı kartı (giydirme e2, ADR-0107): kapak ya da oyunun afişi, oyun etiketi, fiyat, teslim
 * süresi, satıcı ve puanı. Üstüne gelince kart kalkar ve oyununun renginde parlar; ücretli öne
 * çıkarılan kartın çerçevesi altındır. `action` (kalp) kartın bağlantısının dışındadır.
 */
export async function GameCard({
  card,
  locale,
  action,
  promoted,
}: {
  readonly card: ListingCard;
  readonly locale: Locale;
  readonly action?: ReactNode;
  /** Ücretli yer: vitrin rafı ya da sonuçların üstündeki bant. */
  readonly promoted?: 'showcase' | 'top';
}) {
  const [t, tCard, tLevel, format, now] = await Promise.all([
    getTranslations('web.listing'),
    getTranslations('web.games.card'),
    getTranslations('web.sellerLevel'),
    getFormatter(),
    getNow(),
  ]);
  const { game, highlights, store } = card;
  const named = game && game.value !== OTHER ? game : null;
  const { vars } = posterStyle(game?.value ?? OTHER);
  const seller = store ?? card.seller ?? null;
  return (
    <MorphScope kind="listing" id={card.id}>
      <article
        className="game-card group"
        style={vars as CSSProperties}
        data-gold={promoted ? 'true' : undefined}
        data-frame={highlights?.frame ? 'true' : undefined}
        data-game-card={game?.value ?? ''}
      >
        <MorphLink
          href={{
            pathname: '/listing/[slug]',
            params: { slug: listingSlugParam(card.slug, card.id) },
          }}
          className="flex flex-1 flex-col rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          data-testid="listing-card"
        >
          <div className="game-card-media">
            {card.cover ? (
              // Depodaki 320 px küçük görsel; boyut sabit, yerleşim kaymaz.
              <MorphSource>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={card.cover}
                  alt=""
                  width={320}
                  height={320}
                  loading="lazy"
                  className="size-full object-cover transition duration-500 motion-safe:group-hover:scale-105"
                />
              </MorphSource>
            ) : (
              <MorphSource>
                <GamePoster
                  game={game ?? { value: OTHER, name: card.category ?? '', imageUrl: null }}
                  locale={locale}
                />
              </MorphSource>
            )}
            <div className="absolute left-2 top-2 z-[3] flex flex-col items-start gap-1">
              {promoted ? (
                <span className="game-gold-badge" data-testid="game-card-promoted">
                  {promoted === 'showcase' ? tCard('showcase') : t('promoted')}
                </span>
              ) : null}
              {highlights?.urgent ? (
                <span
                  className="rounded-md bg-danger px-2 py-0.5 text-xs font-bold text-danger-foreground"
                  data-testid="listing-card-urgent"
                >
                  {t('urgent')}
                </span>
              ) : null}
              {card.status === 'SOLD' ? (
                <span className="rounded-md bg-black/70 px-2 py-0.5 text-xs font-bold text-white">
                  {t('sold')}
                </span>
              ) : null}
            </div>
            {/* Afişte oyunun adı zaten yazar; etiket yalnızca fotoğrafın üstünde. */}
            {card.cover && named ? (
              <span className="game-card-tag" data-testid="game-card-game">
                {named.name}
              </span>
            ) : null}
          </div>
          <div className="flex flex-1 flex-col gap-1.5 p-3">
            {card.category ? (
              <p className="truncate text-[0.7rem] font-bold uppercase tracking-wider text-muted-foreground">
                {card.category}
              </p>
            ) : null}
            <h3
              className={`line-clamp-2 text-sm leading-snug ${highlights?.bold ? 'font-extrabold' : 'font-medium'}`}
              data-bold={highlights?.bold ? 'true' : undefined}
            >
              {card.title}
            </h3>
            {card.skin ? (
              <p
                className="flex w-fit items-center gap-1.5 rounded-md border border-border px-1.5 py-0.5 text-xs font-bold tabular-nums"
                data-testid="game-card-wear"
              >
                {card.skin.code}
                {card.skin.wear === null ? null : (
                  <span className="font-medium text-muted-foreground">
                    {formatNumberInput(card.skin.wear, locale)}
                  </span>
                )}
              </p>
            ) : null}
            {card.price ? (
              <p className="text-lg font-black tabular-nums text-price">
                {formatPrice(card.price, locale)}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">{t('noPrice')}</p>
            )}
            {card.safePayment ? (
              <p
                className="flex items-center gap-1 text-xs font-semibold text-trust"
                data-testid="game-card-safe"
              >
                <Glyph name="shield" className="size-3.5" strokeWidth={2.25} />
                {t('safePayment')}
              </p>
            ) : null}
            {card.deliveryTime ? <DeliveryBadge time={card.deliveryTime} /> : null}
            <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-2 text-xs text-muted-foreground">
              {seller ? (
                <span className="flex min-w-0 items-center gap-1" data-testid="game-card-seller">
                  <span
                    className="truncate font-semibold text-foreground"
                    data-testid={store ? 'listing-card-store' : undefined}
                  >
                    {seller.name}
                  </span>
                  {store?.verified ? <VerifiedTick label={tCard('verified')} /> : null}
                  {seller.level ? (
                    <LevelMedal
                      level={seller.level}
                      size={16}
                      label={tLevel(`levels.${seller.level}`)}
                    />
                  ) : null}
                  {seller.rating === null ? null : (
                    <span className="shrink-0 whitespace-nowrap">
                      <span aria-hidden className="text-warning-foreground">
                        {STAR}
                      </span>{' '}
                      <span aria-hidden>{format.number(seller.rating)}</span>
                      <span className="sr-only">{tCard('rating', { value: seller.rating })}</span>
                    </span>
                  )}
                </span>
              ) : (
                <span />
              )}
              {card.publishedAt ? (
                <time dateTime={card.publishedAt} className="shrink-0 whitespace-nowrap">
                  {format.relativeTime(new Date(card.publishedAt), { now, style: NARROW })}
                </time>
              ) : null}
            </div>
          </div>
        </MorphLink>
        {action ? <div className="absolute right-2 top-2 z-[3]">{action}</div> : null}
      </article>
    </MorphScope>
  );
}
