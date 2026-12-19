import { formatMoney } from '@argus/i18n';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Chip } from '../components/chip';
import { Line } from '../components/orders/line';
import { PlacePicker } from '../components/place-picker';
import { StandingNote } from '../components/standing-banner';
import { Body, Button, Card, Heading, Loading, Notice, Screen, TextField } from '../components/ui';
import type { PublicListing } from '../lib/api/listing-types';
import type { Money } from '../lib/api/order-types';
import { inApp, needsAddress, siteBuyUrl } from '../lib/checkout';
import { env } from '../lib/env';
import { priceText } from '../lib/format';
import { usePreferences } from '../lib/preferences';
import { useSession } from '../lib/session';
import { isBlocked } from '../lib/standing';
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
  const [picking, setPicking] = useState(false);
  const { fulfillment, quote, address, errors } = view;
  if (view.load.status !== 'ready' || !fulfillment) return null;
  const { fulfillments } = view.load;
  const cod = fulfillment === 'CASH_ON_DELIVERY';
  const withAddress = needsAddress(fulfillment);
  const { carriers } = view;
  const point = address.kind === 'POINT';
  const fmt = (m: Money) => formatMoney(m, locale);
  const field = (name: string) => errors.fields[`address.${name}`];
  const placeError = field('placeId');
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
        <Card>
          <View style={styles.gap} testID="checkout-address">
            <Heading>{t('orders.checkout.address')}</Heading>
            {carriers.length > 0 ? (
              <View style={styles.chips} accessibilityRole="radiogroup">
                {(['ADDRESS', 'POINT'] as const).map((option) => (
                  <Chip
                    key={option}
                    label={t(`orders.checkout.kind.${option}`)}
                    active={address.kind === option}
                    onPress={() => view.update({ kind: option })}
                    testID={`address-kind-${option}`}
                  />
                ))}
              </View>
            ) : null}
            <TextField
              label={t('orders.checkout.fullName')}
              value={address.fullName}
              onChangeText={(fullName) => view.update({ fullName })}
              autoComplete="name"
              maxLength={100}
              error={field('fullName')}
              testID="address-fullName"
            />
            <TextField
              label={t('orders.checkout.phone')}
              value={address.phone}
              onChangeText={(phone) => view.update({ phone })}
              keyboardType="phone-pad"
              autoComplete="tel"
              maxLength={20}
              error={field('phone')}
              testID="address-phone"
            />
            {point ? (
              <>
                <Body>{t('orders.checkout.carrier')}</Body>
                <View style={styles.chips}>
                  {carriers.map((option) => (
                    <Chip
                      key={option}
                      label={t(`orders.carriers.${option}`)}
                      active={address.carrier === option}
                      onPress={() => view.update({ carrier: option })}
                      testID={`address-carrier-${option}`}
                    />
                  ))}
                </View>
                <TextField
                  label={t('orders.checkout.pointCode')}
                  value={address.pointCode}
                  onChangeText={(pointCode) => view.update({ pointCode })}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={40}
                  error={field('pointCode') ?? field('carrier')}
                  testID="address-pointCode"
                />
                <Body muted>{t('orders.checkout.pointCodeHint')}</Body>
              </>
            ) : (
              <>
                <Body>{t('orders.app.place')}</Body>
                {picking ? (
                  <PlacePicker
                    onPick={(place) => {
                      view.update({ place });
                      setPicking(false);
                    }}
                    onCancel={() => setPicking(false)}
                    testID="address-place-picker"
                  />
                ) : (
                  <Button
                    label={address.place?.name ?? t('orders.checkout.choose')}
                    variant="secondary"
                    onPress={() => setPicking(true)}
                    testID="address-place"
                  />
                )}
                {placeError ? (
                  <Notice tone="error" testID="address-place-error">
                    {placeError}
                  </Notice>
                ) : null}
                <TextField
                  label={t('orders.checkout.neighborhood')}
                  value={address.neighborhood}
                  onChangeText={(neighborhood) => view.update({ neighborhood })}
                  maxLength={100}
                  error={field('neighborhood')}
                  testID="address-neighborhood"
                />
                <TextField
                  label={t('orders.checkout.line')}
                  value={address.line}
                  onChangeText={(line) => view.update({ line })}
                  autoComplete="street-address"
                  maxLength={250}
                  multiline
                  error={field('line')}
                  testID="address-line"
                />
                <TextField
                  label={t('orders.checkout.postalCode')}
                  value={address.postalCode}
                  onChangeText={(postalCode) => view.update({ postalCode })}
                  keyboardType="number-pad"
                  autoComplete="postal-code"
                  maxLength={10}
                  error={field('postalCode')}
                  testID="address-postalCode"
                />
              </>
            )}
          </View>
        </Card>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
});
