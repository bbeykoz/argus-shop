import { formatMoney } from '@argus/i18n';
import { listingSlugParam } from '@argus/types';
import { Alert, Avatar, Button, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Link } from '../../../../i18n/navigation';
import { pageContext } from '../../../../server/context';
import { loadCheckout } from '../../../../server/messaging';
import { requireUser } from '../../../../server/require-user';
import { counterpartName } from '../../../../lib/messaging';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.messages');
  return { title: t('checkoutTitle'), robots: { index: false } };
}

/**
 * Ödeme sayfası iskeleti (Faz 4d): kabul edilen teklifin kilitli tutarı, ilan ve satıcı.
 * Güvenli Öde Faz 5'te; o zamana kadar düğme kapalı ve platform dışı ödeme uyarısı görünür.
 * Komisyon önizlemesi Faz 5'te (oranlar henüz tanımlı değil).
 */
export default async function CheckoutPage({ params }: PageProps<'/[locale]/checkout/[offerId]'>) {
  const { offerId } = await params;
  await requireUser({ pathname: '/checkout/[offerId]', params: { offerId } });
  const checkout = await loadCheckout(offerId);
  if (!checkout) notFound();
  const t = await getTranslations('web.messages');
  const tPayment = await getTranslations('payment');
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
              <img src={listing.cover} alt="" className="h-16 w-16 rounded-md object-cover" />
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
      <Button
        variant="trust"
        size="lg"
        disabled={!checkout.safePayEnabled || !checkout.listingAvailable}
        data-testid="checkout-pay"
      >
        {t('checkoutPay')}
      </Button>
      {!checkout.safePayEnabled ? <Alert tone="warning">{t('checkoutSoon')}</Alert> : null}
      <p className="text-xs text-muted-foreground">{tPayment('offPlatformWarning')}</p>
      <Link
        href={{ pathname: '/messages/[id]', params: { id: checkout.conversationId } }}
        className="text-sm text-primary hover:underline"
      >
        ← {t('backToConversation')}
      </Link>
    </div>
  );
}
