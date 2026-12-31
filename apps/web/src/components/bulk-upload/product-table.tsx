'use client';

import { formatMoney } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { Badge, cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import type { BulkUploadProduct } from '../../lib/bulk-upload';

/** Dosyadaki ürünler; hatalılar üstte ve hatası satır satır yazılı. */
export function ProductTable({
  products,
  locale,
}: {
  readonly products: readonly BulkUploadProduct[];
  readonly locale: Locale;
}) {
  const t = useTranslations('web.bulkUpload.result');
  const tStatus = useTranslations('listing.status');
  const sorted = [...products].sort(
    (a, b) => Number(b.issues.length > 0) - Number(a.issues.length > 0) || a.line - b.line,
  );
  return (
    <ul
      tabIndex={0}
      aria-label={t('list')}
      className="flex max-h-[28rem] flex-col divide-y divide-border overflow-auto rounded-xl border border-border"
      data-testid="bulk-products"
    >
      {sorted.map((product) => {
        const broken = product.issues.length > 0;
        return (
          <li
            key={`${product.line}-${product.code}`}
            className={cn('flex flex-col gap-1 p-3', broken && 'bg-danger/10')}
            data-testid="bulk-product"
            data-state={broken ? 'faulty' : product.listingId ? 'existing' : 'ready'}
          >
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-mono text-xs text-muted-foreground">{product.code}</span>
              <span className="min-w-0 flex-1 basis-48 truncate font-medium">{product.title}</span>
              <span className="text-sm text-muted-foreground">
                {product.variants > 0
                  ? t('variants', { count: product.variants, stock: product.stock ?? 0 })
                  : product.stock === null
                    ? null
                    : t('stock', { stock: product.stock })}
              </span>
              {product.price ? (
                <span className="font-semibold">{formatMoney(product.price, locale)}</span>
              ) : null}
              <Badge tone={broken ? 'accent' : product.listingId ? 'neutral' : 'trust'}>
                {broken ? t('faulty') : product.status ? tStatus(product.status) : t('ready')}
              </Badge>
            </div>
            {broken ? (
              <ul className="list-inside list-disc text-sm text-danger">
                {product.issues.map((issue, i) => (
                  <li key={i}>
                    {t('issue', {
                      line: issue.line,
                      column: issue.column,
                      reason: t(`issues.${issue.code}`),
                    })}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
