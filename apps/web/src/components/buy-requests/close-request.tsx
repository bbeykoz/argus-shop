'use client';

import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { closeBuyRequestAction } from '../../server/actions/buy-requests';

/** Sahibi alım ilanını kapatır; kapanan ilan yeniden açılmaz (süresi dolan yenilenir). */
export function CloseRequest({ id }: { readonly id: string }) {
  const t = useTranslations('web.buyRequests.owner');
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        data-testid="wanted-close"
        onClick={() => {
          if (!window.confirm(t('confirm'))) return;
          startTransition(async () => {
            const result = await closeBuyRequestAction(id);
            setError(result.status === 'error' ? (result.message ?? null) : null);
          });
        }}
      >
        {t('close')}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
