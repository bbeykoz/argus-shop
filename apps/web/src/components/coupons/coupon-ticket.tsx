import { formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { useTranslations } from 'next-intl';
import type { CSSProperties, ReactNode } from 'react';
import type { CouponView } from '../../lib/coupons';

/** Beyaz yazıyla en az 4,5:1 karşıtlık veren koçan renkleri. */
const TINTS = { store: '#9a3412', platform: '#166534', personal: '#6b21a8' } as const;

/** "%20" veya "50 ₺". */
export function useCouponValue(locale: Locale) {
  const t = useTranslations('web.coupons');
  return (coupon: Pick<CouponView, 'percentBps' | 'amount'>) =>
    coupon.percentBps
      ? t('percent', { value: coupon.percentBps / 100 })
      : coupon.amount
        ? formatMoney(coupon.amount, locale, { trimZeros: true })
        : '';
}

/**
 * Kupon bileti: koçanda indirim, yanında koşullar ve işlem. Mağaza, Argus ve kişiye özel kupon
 * renginden ayrılır; tür başlıkta da yazar.
 */
export function CouponTicket({
  coupon,
  locale,
  ends,
  children,
}: {
  readonly coupon: Pick<
    CouponView,
    'code' | 'source' | 'amount' | 'percentBps' | 'maxDiscount' | 'minBasket' | 'personal' | 'store'
  >;
  readonly locale: Locale;
  /** Biçimlenmiş son gün; davet tanıtımında kupon henüz yoktur. */
  readonly ends?: string;
  readonly children?: ReactNode;
}) {
  const t = useTranslations('web.coupons');
  const value = useCouponValue(locale)(coupon);
  const money = (amount: { amountMinor: number; currency: 'TRY' | 'EUR' }) =>
    formatMoney(amount, locale, { trimZeros: true });
  const platform = coupon.source === 'PLATFORM';
  const tint = coupon.personal ? TINTS.personal : platform ? TINTS.platform : TINTS.store;
  const conditions = [
    coupon.minBasket.amountMinor > 0
      ? t('minBasket', { amount: money(coupon.minBasket) })
      : t('noMinBasket'),
    coupon.maxDiscount ? t('maxDiscount', { amount: money(coupon.maxDiscount) }) : null,
    // Argus kuponu siparişin komisyonuyla sınırlıdır (ADR-0119): yazan tutar üst sınırdır.
    platform ? t('platformLimit') : null,
  ].filter(Boolean);
  return (
    <article
      className="coupon-ticket flex min-h-24 overflow-hidden rounded-xl bg-muted"
      data-testid="coupon"
      data-code={coupon.code}
    >
      <div
        className="coupon-stub flex shrink-0 flex-col items-center justify-center px-2 text-center text-white"
        style={{ '--coupon-tint': tint } as CSSProperties}
      >
        <span className="text-2xl leading-tight font-black tabular-nums">{value}</span>
        <span className="text-xs font-semibold">{t('discount')}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-3 pr-3 pl-5">
        <h3 className="truncate text-sm font-bold">
          {coupon.personal ? t('personal') : (coupon.store?.name ?? t('platform'))}
        </h3>
        <p className="text-xs text-muted-foreground">{conditions.join(' · ')}</p>
        {ends ? <p className="text-xs text-muted-foreground">{t('ends', { date: ends })}</p> : null}
        {children}
      </div>
    </article>
  );
}
