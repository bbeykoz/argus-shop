import {
  getMarketConfig,
  PARCEL_SIZES,
  QuoteError,
  quoteOrder,
  type FeeTable,
} from '@argus/config';
import { currencySymbol, formatMoney, parseAmountInput } from '@argus/i18n';
import {
  allowedDelivery,
  money,
  priceRequired,
  safePaymentAllowed,
  tradeOptionsAllowed,
} from '@argus/types';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { depositMode, depositRange } from '../../lib/quick-listing';
import { useSession } from '../../lib/session';
import type { QuickListing } from '../../lib/use-quick-listing';
import { RADIUS, SPACE, TYPE, usePalette } from '../../theme';
import { Chip } from '../chip';
import { Body, Checkbox, Heading, TextField, Toggle } from '../ui';
import { useIssueText } from './issue-text';

/** Geçerli komisyon tablosu (market ayarıyla değişebilir); gelmezse yapılandırmadaki. */
function useFees(): FeeTable | null {
  const { api } = useSession();
  const [fees, setFees] = useState<FeeTable | null>(null);
  useEffect(() => {
    let live = true;
    void api.request<FeeTable>('/v1/fees', { auth: false }).then((result) => {
      if (live && result.ok) setFees(result.data);
    });
    return () => {
      live = false;
    };
  }, [api]);
  return fees;
}

/**
 * Fiyat ve seçenekler: fiyat, pazarlık, takas, teslimat, Güvenli Öde. Kargoda paket boyutu ve
 * ücreti ödeyen; Güvenli Öde'de satıcının eline geçecek tutar (ödeme sayfasıyla aynı hesap).
 * Kapora kategorisinde (araç, emlak) Güvenli Öde kaporadır.
 */
export function PriceStep({ flow }: { readonly flow: QuickListing }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const issue = useIssueText(flow.issues);
  const deliveryError = issue('delivery');
  const fees = useFees();
  const { draft, market, locale } = flow;
  const type = draft.category?.listingType ?? 'PHYSICAL';
  const config = getMarketConfig(market);
  const ctx = { market, locale, type, categoryKeys: draft.category?.keys ?? [] };
  const deposit = depositMode(ctx);
  const bounds = depositRange(draft, ctx);
  const shipping = draft.delivery.includes('SHIPPING');
  const price = parseAmountInput(draft.priceText.trim(), config.currency, locale);

  const earnings = (() => {
    if (!draft.safePayment || deposit || !price || price <= 0) return null;
    try {
      return quoteOrder(fees ? { ...config.payments, ...fees } : config.payments, {
        item: money(price, config.currency),
        shipping: money(
          shipping ? config.shipping.parcelPrices[draft.parcelSize] : 0,
          config.currency,
        ),
        shippingPayer: draft.shippingPayer,
        categoryKeys: ctx.categoryKeys,
        mediated: false,
      });
    } catch (error) {
      if (error instanceof QuoteError) return null;
      throw error;
    }
  })();

  return (
    <View style={styles.step} testID="sell-step-price">
      <Heading>{t('sell.price.title')}</Heading>
      <TextField
        label={t(priceRequired(type) ? 'sell.price.label' : 'sell.price.labelOptional', {
          currency: currencySymbol(config.currency, locale),
        })}
        value={draft.priceText}
        onChangeText={(priceText) => flow.update({ priceText })}
        keyboardType="decimal-pad"
        error={issue('priceMinor')}
        testID="sell-price"
      />
      {tradeOptionsAllowed(type) ? (
        <>
          <Toggle
            label={t('sell.price.negotiable')}
            value={draft.negotiable}
            onChange={(negotiable) => flow.update({ negotiable })}
            testID="sell-negotiable"
          />
          <Toggle
            label={t('sell.price.swap')}
            value={draft.swap}
            onChange={(swap) => flow.update({ swap })}
            testID="sell-swap"
          />
        </>
      ) : null}

      <View style={styles.group}>
        <Text style={[TYPE.label, { color: palette.foreground }]}>{t('sell.price.delivery')}</Text>
        {allowedDelivery(type).map((option) => (
          <Checkbox
            key={option}
            checked={draft.delivery.includes(option)}
            onChange={(on) =>
              flow.update({
                delivery: on
                  ? [...draft.delivery, option]
                  : draft.delivery.filter((d) => d !== option),
              })
            }
            label={<Body>{t(`sell.price.deliveryOption.${option}`)}</Body>}
            accessibilityLabel={t(`sell.price.deliveryOption.${option}`)}
            testID={`sell-delivery-${option}`}
          />
        ))}
        {deliveryError ? (
          <Text style={[TYPE.small, { color: palette.danger }]}>{deliveryError}</Text>
        ) : null}
      </View>

      {shipping ? (
        <View style={styles.group} testID="sell-parcel">
          <Text style={[TYPE.label, { color: palette.foreground }]}>{t('sell.price.parcel')}</Text>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {PARCEL_SIZES.map((size) => (
              <Chip
                key={size}
                label={t('sell.price.parcelSize', {
                  size: t(`sell.price.parcelName.${size}`),
                  price: formatMoney(
                    money(config.shipping.parcelPrices[size], config.currency),
                    locale,
                  ),
                })}
                active={draft.parcelSize === size}
                onPress={() => flow.update({ parcelSize: size })}
                testID={`sell-parcel-${size}`}
              />
            ))}
          </View>
          <Text style={[TYPE.label, { color: palette.foreground }]}>{t('sell.price.payer')}</Text>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {(['BUYER', 'SELLER'] as const).map((payer) => (
              <Chip
                key={payer}
                label={t(`sell.price.payerName.${payer}`)}
                active={draft.shippingPayer === payer}
                onPress={() => flow.update({ shippingPayer: payer })}
                testID={`sell-payer-${payer}`}
              />
            ))}
          </View>
        </View>
      ) : null}

      {safePaymentAllowed(type) ? (
        <View
          style={[styles.card, { borderColor: palette.trust, backgroundColor: palette.trustMuted }]}
        >
          <Toggle
            label={deposit ? t('sell.price.depositTitle') : t('sell.price.safeTitle')}
            value={draft.safePayment}
            onChange={(safePayment) => flow.update({ safePayment })}
            testID="sell-safe-payment"
          />
          <Body muted>
            {deposit
              ? t('sell.price.depositBody', {
                  fee: formatMoney(money(config.deposit.buyerFeeMinor, config.currency), locale),
                  days: config.deposit.appointmentDays,
                })
              : t('sell.price.safeBody')}
          </Body>
          {draft.safePayment && deposit ? (
            <TextField
              label={t('sell.price.deposit')}
              value={draft.depositText}
              onChangeText={(depositText) => flow.update({ depositText })}
              keyboardType="decimal-pad"
              placeholder={
                bounds
                  ? t('sell.price.depositHint', {
                      min: formatMoney(money(bounds.minMinor, config.currency), locale),
                      max: formatMoney(money(bounds.maxMinor, config.currency), locale),
                    })
                  : undefined
              }
              error={issue('depositMinor')}
              testID="sell-deposit"
            />
          ) : null}
          {earnings ? (
            <View style={styles.earnings} testID="sell-earnings">
              <Line
                label={t('sell.price.earnings.price')}
                value={formatMoney(earnings.item, locale)}
              />
              <Line
                label={t('sell.price.earnings.commission')}
                value={`−${formatMoney(earnings.sellerCommission, locale)}`}
              />
              {earnings.sellerShipping.amountMinor > 0 ? (
                <Line
                  label={t('sell.price.earnings.shipping')}
                  value={`−${formatMoney(earnings.sellerShipping, locale)}`}
                />
              ) : null}
              <Line
                label={t('sell.price.earnings.net')}
                value={formatMoney(earnings.sellerNet, locale)}
                strong
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Line({
  label,
  value,
  strong,
}: {
  readonly label: string;
  readonly value: string;
  readonly strong?: boolean;
}) {
  const palette = usePalette();
  const style = [TYPE.body, { color: palette.foreground }, strong && styles.bold];
  return (
    <View style={styles.line}>
      <Text style={style}>{label}</Text>
      <Text style={style}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  step: { gap: SPACE.md },
  group: { gap: SPACE.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  card: { gap: SPACE.sm, padding: SPACE.md, borderWidth: 1, borderRadius: RADIUS.md },
  earnings: { gap: SPACE.xs },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
  bold: { fontWeight: '700' },
});
