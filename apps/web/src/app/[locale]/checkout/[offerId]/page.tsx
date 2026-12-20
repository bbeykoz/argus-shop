import { formatMoney } from '@argus/i18n';
import { listingSlugParam } from '@argus/types';
import { Alert, Avatar, Button, buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Link } from '../../../../i18n/navigation';
import { pageContext } from '../../../../server/context';
import { loadCheckout } from '../../../../server/messaging';
import { requireUser } from '../../../../server/require-user';
import { counterpartName } from '../../../../lib/messaging';
import { PhishingNotice } from '../../../../components/phishing-notice';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.messages');
  return { title: t('checkoutTitle'), robots: { index: false } };
}

/**
 * Kabul edilen teklif (Faz 4d): kilitli tutar, ilan ve satıcı. "Güvenli Öde" satın alma
 * sayfasına teklifle gider (Faz 5f); teslim şekli, adres ve tutar dökümü orada.
 */
export default async function CheckoutPage({ params }: PageProps<'/[locale]/checkout/[offerId]'>) {
  const { offerId } = await params;
  await requireUser({ pathname: '/checkout/[offerId]', params: { offerId } });
  const checkout = await loadCheckout(offerId);
  if (!checkout) notFound();
  const t = await getTranslations('web.messages');
  const { locale } = await pageContext();
  const { listing, offer, seller } = checkout;
  const sellerName = counterpartName(seller) ?? t('deletedUser');

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-8" data-testid="checkout">
      <h1 className="text-2xl font-bold">{t('checkoutTitle')}</h1>
      <Card className="flex flex-col gap-3">
        {listing ? (
          <div className="flex items-center gap-3">
            {listing.cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={listing.cover}
                alt=""
                width={64}
                height={64}
                decoding="async"
                className="h-16 w-16 rounded-md object-cover"
              />
            ) : null}
            <Link
              href={{
                pathname: '/listing/[slug]',
                params: { slug: listingSlugParam(listing.slug, listing.id) },
              }}
              className="font-semibold hover:underline"
            >
              {listing.title}
            </Link>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t('listingGone')}</p>
        )}
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t('checkoutSeller')}:</span>
          <Avatar name={sellerName} src={seller.avatarUrl} size={24} decorative />
          <span>{sellerName}</span>
        </div>
        <div className="flex flex-col gap-1 border-t border-border pt-3">
          <span className="text-sm text-muted-foreground">{t('checkoutAmount')}</span>
          <span className="text-3xl font-bold" data-testid="checkout-amount">
            {formatMoney(offer.amount, locale)}
          </span>
          <span className="text-xs text-muted-foreground">{t('checkoutLocked')}</span>
        </div>
      </Card>
      {!checkout.listingAvailable ? <Alert tone="danger">{t('checkoutUnavailable')}</Alert> : null}
      {checkout.safePayEnabled && checkout.listingAvailable && checkout.listing ? (
        <Link
          href={{
            pathname: '/buy/[listingId]',
            params: { listingId: checkout.listing.id },
            query: { offer: offerId },
          }}
          className={buttonVariants({ variant: 'trust', size: 'lg' })}
          data-testid="checkout-pay"
        >
          {t('checkoutPay')}
        </Link>
      ) : (
        <Button variant="trust" size="lg" disabled data-testid="checkout-pay">
          {t('checkoutPay')}
        </Button>
      )}
      {!checkout.safePayEnabled ? <Alert tone="warning">{t('checkoutSoon')}</Alert> : null}
      <PhishingNotice />
      <Link
        href={{ pathname: '/messages/[id]', params: { id: checkout.conversationId } }}
        className="text-sm text-primary hover:underline"
      >
        ← {t('backToConversation')}
      </Link>
    </div>
  );
}
