import { formatMoney } from '@argus/i18n';
import { Alert, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DevPaymentButtons } from '../../../../components/orders/dev-payment-buttons';
import { Link } from '../../../../i18n/navigation';
import { pageContext } from '../../../../server/context';
import { loadDevPayment } from '../../../../server/orders';
import { devPaymentPending } from '../../../../lib/orders';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.orders');
  return { title: t('dev.title'), robots: { index: false, follow: false } };
}

/**
 * Geliştirme ödeme kuruluşunun sayfası (ADR-0031). Gerçek kuruluşta bu sayfa kuruluşundur;
 * kart bilgisi orada girilir. Burada kart alanı yoktur: sonuç düğmeyle seçilir ve imzalı
 * bildirim olarak işlenir. Geliştirme sağlayıcısı kapalıysa API 404 döner.
 */
export default async function DevPaymentPage({
  params,
}: PageProps<'/[locale]/dev-payment/[session]'>) {
  const { session } = await params;
  const payment = await loadDevPayment(session);
  if (!payment) notFound();
  const t = await getTranslations('web.orders');
  const { locale } = await pageContext();
  const pending = devPaymentPending(payment);

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 px-4 py-10" data-testid="dev-payment">
      <Alert tone="warning">{t('dev.banner')}</Alert>
      <Card className="flex flex-col gap-2 text-center">
        <h1 className="text-xl font-bold">{t('dev.title')}</h1>
        <p className="text-sm text-muted-foreground">{payment.listingTitle}</p>
        <p className="text-3xl font-bold" data-testid="dev-payment-amount">
          {formatMoney(payment.amount, locale)}
        </p>
      </Card>
      {pending ? (
        <DevPaymentButtons session={session} />
      ) : (
        <Alert tone={payment.status === 'SUCCEEDED' ? 'success' : 'info'}>
          {t(`dev.status.${payment.status}`)}
        </Alert>
      )}
      {payment.groupId ? (
        <Link
          href={{ pathname: '/cart/order/[id]', params: { id: payment.groupId } }}
          className="text-center text-sm text-primary hover:underline"
        >
          {t('dev.backToCart')}
        </Link>
      ) : payment.orderId ? (
        <Link
          href={{ pathname: '/account/orders/[id]', params: { id: payment.orderId } }}
          className="text-center text-sm text-primary hover:underline"
        >
          {t('dev.backToOrder')}
        </Link>
      ) : payment.listingId ? (
        <Link
          href={{ pathname: '/account/listings/[id]/promote', params: { id: payment.listingId } }}
          className="text-center text-sm text-primary hover:underline"
        >
          {t('dev.backToPromotion')}
        </Link>
      ) : null}
    </div>
  );
}
