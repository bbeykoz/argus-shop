import { categoryLook, checkoutFulfillments, getMarketConfig, localizedUrl } from '@argus/config';
import { formatDate, formatPrice } from '@argus/i18n';
import { canSafePay, listingSlugParam, type Locale, type Market } from '@argus/types';
import { ImageResponse } from 'next/og';
import { getTranslations } from 'next-intl/server';
import QRCode from 'qrcode';
import { attributeText } from '../components/listing/listing-preview';
import { serverEnv } from '../env';
import type { PublicListing } from '../lib/listing-api';
import { rankedFacts } from '../lib/key-facts';
import {
  dropPercent,
  STORY_SIZE,
  storyPriceSize,
  storyText,
  storyTitleSize,
} from '../lib/story-card';
import { ImageBrand, ImageGlyph, imageFonts, INK, ORANGE } from './share-image';

export interface StoryContent {
  readonly appName: string;
  readonly title: string;
  readonly place: string;
  readonly price: string | null;
  readonly oldPrice: string | null;
  readonly drop: string | null;
  readonly facts: readonly { readonly name: string; readonly value: string }[];
  readonly safePay: string | null;
  readonly scan: string;
  readonly number: string;
  readonly host: string;
  /** Karekodun açtığı adres. */
  readonly url: string;
  readonly glyph: string;
  readonly tint: string;
}

const MAX_FACTS = 3;

/** Karttaki yazılar; yalnızca yayındaki ilan (satılan ilanın hikâyesi olmaz). */
export async function storyContent(
  market: Market,
  locale: Locale,
  listing: PublicListing,
): Promise<StoryContent | null> {
  if (listing.status !== 'ACTIVE') return null;
  const [t, tCommon, tListing] = await Promise.all([
    getTranslations({ locale, namespace: 'web.story' }),
    getTranslations({ locale, namespace: 'common' }),
    getTranslations({ locale, namespace: 'web.listing' }),
  ]);
  const config = getMarketConfig(market);
  const categoryKeys = listing.category.path.map(({ key }) => key);
  const category = listing.category.path.at(-1);
  const look = categoryLook(category?.key ?? '');
  const url = localizedUrl(serverEnv().siteUrls[market], locale, 'listing', undefined, {
    slug: listingSlugParam(listing.slug, listing.id),
  });
  const safePay =
    canSafePay({
      safePayment: listing.safePayment,
      status: listing.status,
      paymentsEnabled: config.payments.enabled,
      listingMarket: market,
      viewerMarket: market,
      isOwner: false,
    }) && checkoutFulfillments({ ...listing, categoryKeys }, config).length > 0;
  const percent = dropPercent(listing.price, listing.previousPrice);
  const yesNo = (value: boolean) => tListing(value ? 'yes' : 'no');
  const date = (value: string) => formatDate(new Date(value), locale, config.timeZone);
  return {
    appName: tCommon('appName'),
    title: storyText(listing.title) || storyText(category?.name ?? ''),
    place: (listing.location?.path.map(({ name }) => name) ?? []).slice(-2).reverse().join(', '),
    price: listing.price ? storyText(formatPrice(listing.price, locale)) : null,
    oldPrice:
      percent !== null && listing.previousPrice
        ? storyText(formatPrice(listing.previousPrice, locale))
        : null,
    drop: percent === null ? null : t('drop', { percent }),
    facts: rankedFacts(categoryKeys[0] ?? '', listing.attributes)
      .slice(0, MAX_FACTS)
      .map((attribute) => ({
        name: storyText(attribute.name),
        value: storyText(attributeText(attribute, locale, yesNo, date)),
      })),
    safePay: safePay ? t('safePay') : null,
    scan: t('scan'),
    number: listing.number === undefined ? '' : t('number', { number: String(listing.number) }),
    host: new URL(url).host,
    url,
    glyph: look.icon,
    tint: look.tint,
  };
}

const clip = { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' } as const;

/** Hikâye kartı: 1080×1920, uzay grisi zemin, büyük fotoğraf, fiyat ve karekod (ADR-0150). */
export async function renderStoryCard(
  content: StoryContent,
  photo: ArrayBuffer | null,
): Promise<ArrayBuffer> {
  const [fonts, qr] = await Promise.all([
    imageFonts(),
    QRCode.toDataURL(content.url, { margin: 1, width: 380, errorCorrectionLevel: 'M' }),
  ]);
  const image = new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
        padding: '110px 72px 0',
        background: 'linear-gradient(160deg, #3a3c46, #17181d 62%)',
        color: INK,
        fontFamily: 'Noto Sans',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: -260,
          right: -240,
          width: 820,
          height: 820,
          borderRadius: 820,
          background: content.tint,
          opacity: 0.3,
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: -330,
          left: -260,
          width: 860,
          height: 860,
          borderRadius: 860,
          background: ORANGE,
          opacity: 0.2,
        }}
      />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <ImageBrand name={content.appName} />
        {content.safePay ? (
          <div
            style={{
              display: 'flex',
              padding: '14px 28px',
              borderRadius: 60,
              background: '#15803d',
              color: '#ffffff',
              fontSize: 30,
              fontWeight: 700,
            }}
          >
            {content.safePay}
          </div>
        ) : null}
      </div>
      <div
        style={{
          marginTop: 48,
          width: 936,
          height: 840,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          overflow: 'hidden',
          borderRadius: 56,
          background: `linear-gradient(145deg, ${content.tint}, #1b1c22 130%)`,
          boxShadow: '0 40px 110px rgba(0, 0, 0, 0.55)',
        }}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt=""
            src={`data:image/jpeg;base64,${Buffer.from(photo).toString('base64')}`}
            width={936}
            height={840}
          />
        ) : (
          <ImageGlyph glyph={content.glyph} size={380} />
        )}
        {content.drop ? (
          <div
            style={{
              position: 'absolute',
              top: 32,
              left: 32,
              display: 'flex',
              padding: '14px 30px',
              borderRadius: 60,
              background: '#dc2626',
              color: '#ffffff',
              fontSize: 40,
              fontWeight: 700,
            }}
          >
            {content.drop}
          </div>
        ) : null}
      </div>
      <div
        style={{
          ...clip,
          marginTop: 44,
          width: 936,
          fontSize: storyTitleSize(content.title),
          fontWeight: 700,
          lineHeight: 1.2,
          letterSpacing: -1,
          lineClamp: 2,
        }}
      >
        {content.title}
      </div>
      {content.place ? (
        <div style={{ display: 'flex', marginTop: 10, fontSize: 34, color: '#c9cdd5' }}>
          {content.place}
        </div>
      ) : null}
      {content.price ? (
        <div style={{ display: 'flex', alignItems: 'baseline', marginTop: 14 }}>
          <div
            style={{
              display: 'flex',
              fontSize: storyPriceSize(content.price),
              fontWeight: 700,
              letterSpacing: -3,
              lineHeight: 1.2,
              color: '#ff9a4d',
            }}
          >
            {content.price}
          </div>
          {content.oldPrice ? (
            <div
              style={{
                display: 'flex',
                marginLeft: 28,
                fontSize: 44,
                color: '#aab0bb',
                textDecoration: 'line-through',
              }}
            >
              {content.oldPrice}
            </div>
          ) : null}
        </div>
      ) : null}
      {content.facts.length > 0 ? (
        <div style={{ display: 'flex', marginTop: 26 }}>
          {content.facts.map(({ name, value }, index) => (
            <div
              key={name}
              style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                marginLeft: index === 0 ? 0 : 20,
                padding: '16px 24px',
                borderRadius: 28,
                background: 'rgba(255, 255, 255, 0.09)',
              }}
            >
              <div style={{ ...clip, lineClamp: 1, fontSize: 24, color: '#c9cdd5' }}>{name}</div>
              <div
                style={{
                  ...clip,
                  lineClamp: 1,
                  fontSize: value.length <= 12 ? 34 : 24,
                  lineHeight: '46px',
                  fontWeight: 700,
                }}
              >
                {value}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      <div
        style={{
          position: 'absolute',
          left: 72,
          bottom: 96,
          width: 936,
          display: 'flex',
          alignItems: 'center',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt="" src={qr} width={190} height={190} style={{ borderRadius: 28 }} />
        <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 34 }}>
          <div style={{ display: 'flex', fontSize: 40, fontWeight: 700 }}>{content.scan}</div>
          <div style={{ display: 'flex', marginTop: 8, fontSize: 32, color: '#c9cdd5' }}>
            {content.number}
          </div>
          <div style={{ display: 'flex', marginTop: 4, fontSize: 32, color: '#ff9a4d' }}>
            {content.host}
          </div>
        </div>
      </div>
    </div>,
    { ...STORY_SIZE, fonts },
  );
  return image.arrayBuffer();
}
