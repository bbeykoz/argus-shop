import { formatMoney } from '@argus/i18n';
import { Alert, Badge } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import {
  CancelFavoriteOffer,
  FavoriteOfferForm,
} from '../../../../../../components/favorite-offer/favorite-offer-form';
import { Section } from '../../../../../../components/page-shell';
import { CategoryIcon } from '../../../../../../components/world/category-icon';
import { Link } from '../../../../../../i18n/navigation';
import { pageContext } from '../../../../../../server/context';
import { loadFavoriteOfferOptions } from '../../../../../../server/favorite-offers';
import { requireUser } from '../../../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.favoriteOffer');
  return { title: t('title'), robots: { index: false } };
}

const TONES = { LIVE: 'trust', EXPIRED: 'neutral', CANCELLED: 'neutral' } as const;
const HOUR_MS = 3_600_000;

/** Favorilere özel fiyat (ADR-0130): kaç kişiye gideceği, tutar, önizleme ve geçmiş. */
export default async function FavoriteOfferPage({
  params,
}: PageProps<'/[locale]/account/listings/[id]/favorite-offer'>) {
  const { id } = await params;
  await requireUser({ pathname: '/account/listings/[id]/favorite-offer', params: { id } });
  const options = await loadFavoriteOfferOptions(id);
  if (!options) notFound();
  const t = await getTranslations('web.favoriteOffer');
  const { locale, config, dateTime } = await pageContext();
  const { price, bounds, nextAt } = options;
  const obstacle = !options.enabled
    ? t('disabled')
    : !options.active
      ? t('notActive')
      : options.audience === 0
        ? t('noAudience')
        : nextAt
          ? t('wait', { time: dateTime(nextAt) })
          : !bounds
            ? t('priceTooLow')
            : null;

  return (
    <Section title={t('title')} description={options.listing.title}>
      <Link href="/account/listings" className="text-sm text-primary hover:underline">
        ← {t('back')}
      </Link>
      <p className="text-sm text-muted-foreground">{t('description')}</p>
      {options.audience > 0 ? (
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
          <CategoryIcon icon="heart" tint="#db2777" className="size-12 rounded-xl shadow-none" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-lg font-bold" data-testid="favorite-offer-audience">
              {t('audience', { count: options.audience })}
            </p>
            <p className="text-xs text-muted-foreground">{t('privacy')}</p>
          </div>
        </div>
      ) : null}
      {obstacle || !price || !bounds ? (
        <Alert tone="info" data-testid="favorite-offer-closed">
          {obstacle ?? t('notActive')}
        </Alert>
      ) : (
        <FavoriteOfferForm
          listingId={options.listing.id}
          price={price}
          bounds={bounds}
          audience={options.audience}
          expiresAt={new Date(Date.now() + options.hours * HOUR_MS).toISOString()}
          referenceDays={config.messaging.favoriteOffer.referenceDays}
          locale={locale}
          timeZone={config.timeZone}
        />
      )}
      {options.offers.length > 0 ? (
        <section aria-labelledby="favorite-offer-history" className="flex flex-col gap-2">
          <h2 id="favorite-offer-history" className="font-semibold">
            {t('history')}
          </h2>
          <ul className="flex flex-col divide-y divide-border" data-testid="favorite-offer-history">
            {options.offers.map((offer) => (
              <li
                key={offer.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
                data-status={offer.status}
              >
                <div className="flex flex-col gap-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-bold tabular-nums">
                      {formatMoney(offer.amount, locale)}
                    </span>
                    <Badge tone={TONES[offer.status]}>{t(`status.${offer.status}`)}</Badge>
                  </p>
                  <p className="text-sm">
                    {t('result', { recipients: offer.recipients, accepted: offer.accepted })}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t('until', { time: dateTime(offer.expiresAt) })}
                  </p>
                </div>
                {offer.status === 'LIVE' ? (
                  <CancelFavoriteOffer listingId={options.listing.id} />
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </Section>
  );
}
