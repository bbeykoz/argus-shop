'use client';

import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

/** Paylaş: cihazın paylaşım menüsü, yoksa bağlantıyı panoya kopyalar. */
export function ShareButton({ url, title }: { readonly url: string; readonly title: string }) {
  const t = useTranslations('web.listingPage');
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        data-testid="share-button"
        onClick={async () => {
          if (typeof navigator.share === 'function') {
            await navigator.share({ title, url }).catch(() => undefined);
            return;
          }
          await navigator.clipboard?.writeText(url).catch(() => undefined);
          setCopied(true);
        }}
      >
        {t('share')}
      </Button>
      <span aria-live="polite" className="text-xs text-muted-foreground">
        {copied ? t('linkCopied') : null}
      </span>
    </div>
  );
}
