'use client';

import type { Locale } from '@argus/types';
import { useTransition } from 'react';
import { useRouter } from '../../i18n/navigation';
import type { CouponOutcome, CouponView } from '../../lib/coupons';
import { CouponBox } from './coupon-box';

/** Sepetin kuponu adreste durur (`?coupon=`): sayfa yenilense de geri dönülse de kaybolmaz. */
export function CartCoupon({
  page,
  ...props
}: {
  readonly page: '/cart' | '/cart/checkout';
  readonly outcome: CouponOutcome | null;
  readonly suggestions: readonly CouponView[];
  readonly locale: Locale;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <CouponBox
      {...props}
      pending={pending}
      onApply={(code) =>
        startTransition(() =>
          router.replace(
            { pathname: page, ...(code ? { query: { coupon: code } } : {}) },
            { scroll: false },
          ),
        )
      }
    />
  );
}
