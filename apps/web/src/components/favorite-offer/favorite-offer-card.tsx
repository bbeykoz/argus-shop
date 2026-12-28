import { formatDateTime, formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { savingRate } from '../../lib/favorite-offer';
import type { MoneyView } from '../../lib/listing-api';

/**
 * Özel fiyat kutusunun görünümü. Alıcının ilan sayfasında, favorilerinde ve satıcının önizlemesinde
 * aynıdır: satıcı ne gönderdiğini görür.
 */
export function FavoriteOfferCard({
  amount,
  price,
  expiresAt,
  locale,
  timeZone,
  compact = false,
  children,
}: {
  readonly amount: MoneyView;
  readonly price: MoneyView | null;
  readonly expiresAt: string;
  readonly locale: Locale;
  readonly timeZone: string;
  readonly compact?: boolean;
  readonly children?: ReactNode;
}) {
  const t = useTranslations('web.favoriteOffer');
  const rate = price ? savingRate(price.amountMinor, amount.amountMinor) : 0;
  return (
    <div
      className={cn(
        'relative flex flex-col gap-2 overflow-hidden rounded-xl border-2 border-dashed border-accent bg-accent/10',
        compact ? 'p-3' : 'p-4',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-sm font-bold">
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            width={18}
            height={18}
            fill="currentColor"
            className="text-accent"
          >
            <path d="M12 21s-7.5-4.6-10-9.3C.2 8.3 2 4.5 5.7 4.5c2.3 0 4.3 1.3 6.3 3.7 2-2.4 4-3.7 6.3-3.7 3.7 0 5.5 3.8 3.7 7.2C19.5 16.4 12 21 12 21Z" />
          </svg>
          {t('badge')}
        </span>
        {rate > 0 ? (
          <span className="rounded-full bg-trust px-2 py-0.5 text-xs font-bold text-trust-foreground">
            {t('saving', { rate })}
          </span>
        ) : null}
      </div>
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span
          className={cn('font-black tabular-nums', compact ? 'text-xl' : 'text-3xl')}
          data-testid="favorite-offer-amount"
        >
          {formatMoney(amount, locale)}
        </span>
        {price ? (
          <span className="text-xs text-muted-foreground">
            {t('listPrice', { price: formatMoney(price, locale) })}
          </span>
        ) : null}
      </p>
      {compact ? null : <p className="text-sm">{t('reason')}</p>}
      <p className="text-xs text-muted-foreground">
        {t('until', { time: formatDateTime(new Date(expiresAt), locale, timeZone) })}
      </p>
      {children}
    </div>
  );
}
