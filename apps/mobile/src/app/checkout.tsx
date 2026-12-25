import { formatMoney } from '@argus/i18n';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Chip } from '../components/chip';
import { AddressCard } from '../components/orders/address-card';
import { Line } from '../components/orders/line';
import { StandingNote } from '../components/standing-banner';
import { Body, Button, Card, Heading, Loading, Notice, Screen } from '../components/ui';
import type { PublicListing } from '../lib/api/listing-types';
import type { Money } from '../lib/api/order-types';
import { inApp, needsAddress, siteBuyUrl } from '../lib/checkout';
import { env } from '../lib/env';
import { priceText } from '../lib/format';
import { usePreferences } from '../lib/preferences';
import { useSession } from '../lib/session';
import { isBlocked } from '@argus/types';
import { checkoutParams, useCheckout } from '../lib/use-checkout';
import { SPACE } from '../theme';

/**
 * Güvenli Öde ile satın alma (ADR-0076): "Hemen Al" veya kabul edilen teklif (`offer`). Kart
 * bilgisi uygulamada sorulmaz; sipariş açılınca ödeme kuruluşunun sayfası açılır. Dijital teslim
 * ve kapora sitede tamamlanır.
 */
export default function CheckoutScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ listing?: string; offer?: string }>();
  const { listingId, offerId } = checkoutParams(params.listing, params.offer);
  if (!listingId) {
    return (
      <Screen testID="checkout-screen">
        <Notice tone="error" testID="checkout-error">
          {t('listing.notFound')}
        </Notice>
      </Screen>
    );
  }
  return <Checkout listingId={listingId} offerId={offerId} />;
}

function Checkout({
  listingId,
  offerId,
}: {
  readonly listingId: string;
  readonly offerId: string | undefined;
}) {
  const { t } = useTranslation();
  const { me, status } = useSession();
  const { market, suggestedMarket, locale } = usePreferences();
  const view = useCheckout(listingId, offerId);
  const { load, allowed } = view;

  if (load.status === 'loading' || status === 'loading') return <Loading />;
  if (load.status === 'error') {
    return (
      <Screen testID="checkout-screen">
        <Notice tone="error" testID="checkout-error">
          {load.message}
        </Notice>
        <Button label={t('states.retry')} variant="secondary" onPress={() => void view.reload()} />
      </Screen>
    );
  }

  const { listing, fulfillments } = load;
  const deposit = fulfillments.includes('DEPOSIT');
  const site = siteBuyUrl(env.siteUrls[market ?? suggestedMarket], locale, listing.id, offerId);
  let body;
  if (isBlocked(me?.status, 'buy')) {
    body = <StandingNote />;
  } else if (!allowed || fulfillments.length === 0) {
    body = (
      <Notice tone="warning" testID="checkout-unavailable">
        {t('orders.checkout.unavailable')}
      </Notice>
    );
  } else if (!inApp(fulfillments)) {
    body = (
      <Card>
        <Body testID="checkout-site-hint">{t('orders.app.checkoutOnSite')}</Body>
        <Button
          label={t('orders.app.siteContinue')}
          onPress={() => void openBrowserAsync(site)}
          testID="checkout-site"
        />
      </Card>
    );
  } else {
    body = <CheckoutForm view={view} />;
  }

  return (
    <Screen testID="checkout-screen">
      <Stack.Screen
        options={{
          title: deposit ? t('orders.checkout.depositTitle') : t('orders.checkout.title'),
        }}
      />
      <ListingSummary listing={listing} offer={Boolean(offerId)} />
      {body}
      <Body muted>{t('orders.checkout.cardNote')}</Body>
    </Screen>
  );
}

function ListingSummary({
  listing,
  offer,
}: {
  readonly listing: PublicListing;
  readonly offer: boolean;
}) {
  const { t } = useTranslation();
  const { locale } = usePreferences();
  const price = priceText(listing.price, locale);
  return (
    <Card>
      <Heading>{listing.title}</Heading>
      {price ? <Body muted>{price}</Body> : null}
      {offer ? <Body testID="checkout-offer-note">{t('orders.app.offerNote')}</Body> : null}
    </Card>
  );
}

function CheckoutForm({ view }: { readonly view: ReturnType<typeof useCheckout> }) {
  const { t } = useTranslation();
  const { locale } = usePreferences();
  const { fulfillment, quote, address, errors } = view;
  if (view.load.status !== 'ready' || !fulfillment) return null;
  const { fulfillments } = view.load;
  const cod = fulfillment === 'CASH_ON_DELIVERY';
  const withAddress = needsAddress(fulfillment);
  const { carriers } = view;
  const fmt = (m: Money) => formatMoney(m, locale);
  const amounts = quote?.amounts;

  return (
    <>
      <Card>
        <Heading>{t('orders.checkout.fulfillment')}</Heading>
        {fulfillments.map((option) => (
          <View key={option} style={styles.option}>
            <Chip
              label={t(`orders.fulfillment.${option}`)}
              active={fulfillment === option}
              onPress={() => view.choose(option)}
              testID={`fulfillment-${option}`}
            />
            <Body muted>{t(`orders.fulfillmentHint.${option}`)}</Body>
          </View>
        ))}
      </Card>

      {withAddress ? (
        <AddressCard
          address={address}
          carriers={carriers}
          errors={errors.fields}
          onChange={view.update}
        />
      ) : (
        <Notice tone="info">{t('orders.checkout.pickupHint')}</Notice>
      )}

      {amounts ? (
        <Card>
          <View style={styles.gap} testID="checkout-summary">
            <Heading>{t('orders.checkout.summary')}</Heading>
            <Line label={t('orders.amounts.item')} value={fmt(amounts.item)} />
            {withAddress ? (
              <Line
                label={t('orders.amounts.shipping')}
                value={
                  amounts.shippingPayer === 'SELLER'
                    ? t('orders.amounts.freeShipping')
                    : fmt(amounts.shipping)
                }
              />
            ) : null}
            {amounts.buyerServiceFee.amountMinor > 0 ? (
              <Line label={t('orders.amounts.serviceFee')} value={fmt(amounts.buyerServiceFee)} />
            ) : null}
            <Line
              label={t('orders.amounts.total')}
              value={fmt(amounts.buyerTotal)}
              strong
              testID="checkout-total"
            />
            <Body muted>
              {cod ? t('orders.checkout.codNote') : t('orders.checkout.escrowNote')}
            </Body>
          </View>
        </Card>
      ) : null}

      {view.quoteError ? (
        <Notice tone="error" testID="checkout-quote-error">
          {view.quoteError.message}
        </Notice>
      ) : null}
      {quote && !quote.sellerReady ? (
        <Notice tone="warning" testID="checkout-seller-not-ready">
          {t('orders.checkout.sellerNotReady')}
        </Notice>
      ) : null}
      {errors.message ? (
        <Notice tone="error" testID="checkout-submit-error">
          {errors.message}
        </Notice>
      ) : null}
      {view.needsVerify ? (
        <Button
          label={t('orders.checkout.verify')}
          variant="secondary"
          onPress={() => router.push('/phone')}
          testID="checkout-verify"
        />
      ) : null}
      <Button
        label={
          cod
            ? t('orders.checkout.placeCod')
            : amounts
              ? t('orders.checkout.pay', { amount: fmt(amounts.buyerTotal) })
              : t('orders.checkout.title')
        }
        onPress={() => void view.submit()}
        busy={view.submitting}
        disabled={view.quoting || !quote || !quote.sellerReady || Boolean(view.quoteError)}
        testID="checkout-submit"
      />
    </>
  );
}

const styles = StyleSheet.create({
  gap: { gap: SPACE.sm },
  option: { gap: SPACE.xs },
});
