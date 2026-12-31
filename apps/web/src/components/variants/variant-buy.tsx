'use client';

import type { ReactNode } from 'react';
import { Link } from '../../i18n/navigation';
import { useVariantChoice } from './variant-context';

/**
 * Seçenekli üründe "Satın Al" (ADR-0138): seçim tamamsa ödeme sayfasına seçenekle gider, değilse
 * seçiciyi gösterir.
 */
export function VariantBuy({
  listingId,
  className,
  testId,
  children,
}: {
  readonly listingId: string;
  readonly className: string;
  readonly testId: string;
  readonly children: ReactNode;
}) {
  const choice = useVariantChoice();
  if (choice?.variant) {
    return (
      <Link
        href={{
          pathname: '/buy/[listingId]',
          params: { listingId },
          query: { variant: choice.variant.id },
        }}
        prefetch={false}
        className={className}
        data-testid={testId}
      >
        {children}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={className}
      onClick={choice?.ask}
      data-testid={testId}
      data-choose
    >
      {children}
    </button>
  );
}
