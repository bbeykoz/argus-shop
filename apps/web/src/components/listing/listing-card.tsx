import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ListingCardView, type ListingCardViewProps } from './listing-card-view';

/**
 * Vitrin kartı: kapak, başlık, fiyat, yer. `action` köşedeki kalp düğmesi gibi istemci
 * bileşenleri içindir; kartın bağlantısının dışında durur (iç içe etkileşimli öğe olmaz).
 */
export async function ListingCard(props: Omit<ListingCardViewProps, 'labels'>) {
  const t = await getTranslations('web.listing');
  return (
    <ListingCardView
      {...props}
      labels={{
        noPrice: t('noPrice'),
        sold: t('sold'),
        safePayment: t('safePayment'),
        urgent: t('urgent'),
        promoted: t('promoted'),
        store: t('store'),
        video: t('video'),
        units: { km: t('units.km'), area: t('units.area'), hours: t('units.hours') },
      }}
    />
  );
}

/** Kart ızgarası (ekran genişliğine göre 2–4 sütun). */
export function CardGrid({
  children,
  testId,
}: {
  readonly children: ReactNode;
  readonly testId?: string;
}) {
  return (
    <ul
      className="grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
      data-testid={testId}
    >
      {children}
    </ul>
  );
}
