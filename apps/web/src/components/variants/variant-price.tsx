'use client';

import { formatPrice } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useVariantChoice } from './variant-context';

/**
 * Seçilen beden ve rengin fiyatı (ADR-0152); seçilene kadar "100 TL ve üzeri". Seçeneksiz üründe
 * `children` çizilir.
 */
export function VariantPrice({
  locale,
  children,
}: {
  readonly locale: Locale;
  readonly children: ReactNode;
}) {
  const t = useTranslations('web.variants');
  const choice = useVariantChoice();
  if (!choice?.price.price) return children;
  const price = formatPrice(choice.price.price, locale);
  if (!choice.price.from) return price;
  return t.rich('from', {
    price,
    s: (text) => <span className="text-[0.55em] font-semibold text-muted-foreground">{text}</span>,
  });
}

/** İndirimden önceki fiyat ilanın fiyatınındır: farkı olan seçenekte karşılaştırma yapılmaz. */
export function BasePriceOnly({
  amountMinor,
  children,
}: {
  readonly amountMinor: number | undefined;
  readonly children: ReactNode;
}) {
  const shown = useVariantChoice()?.price.price;
  return shown && shown.amountMinor !== amountMinor ? null : children;
}
