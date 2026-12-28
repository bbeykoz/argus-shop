'use client';

import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

/** Kupon kodu ve kopyalama düğmesi; pano kapalıysa kod elle seçilebilir. */
export function CouponCopy({ code }: { readonly code: string }) {
  const t = useTranslations('web.coupons');
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <code className="rounded border border-dashed border-input px-2 py-0.5 text-sm font-bold tracking-wider select-all">
        {code}
      </code>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 px-1.5"
        onClick={() => void copy()}
        aria-label={t('copyOf', { code })}
        data-testid="coupon-copy"
      >
        <span aria-live="polite">{copied ? t('copied') : t('copy')}</span>
      </Button>
    </div>
  );
}
