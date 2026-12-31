import { cn } from '@argus/ui';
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

/** Telefonda ızgara yerine parmakla kayan tek satır; kenarlara kadar uzanır. */
const PHONE_RAIL =
  'max-sm:-mx-4 max-sm:flex max-sm:snap-x max-sm:snap-mandatory max-sm:scroll-px-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:pb-3 max-sm:pt-1 max-sm:[&>li]:flex max-sm:[&>li]:w-44 max-sm:[&>li]:shrink-0 max-sm:[&>li]:snap-start max-sm:[&>li>*]:w-full';

/** Kart ızgarası (ekran genişliğine göre 2–4 sütun). */
export function CardGrid({
  children,
  testId,
  phoneRail = false,
}: {
  readonly children: ReactNode;
  readonly testId?: string;
  /** Alt alta çok bölümü olan sayfada telefon boyunu kısaltır. */
  readonly phoneRail?: boolean;
}) {
  return (
    <ul
      className={cn(
        'grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4',
        phoneRail && PHONE_RAIL,
      )}
      data-testid={testId}
    >
      {children}
    </ul>
  );
}
