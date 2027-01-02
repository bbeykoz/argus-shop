'use client';

import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { renewBuyRequestAction } from '../../server/actions/buy-requests';
import { useHydrated } from '../form-parts';

/** Süresi dolan alım ilanını tek dokunuşla yeniden yayınlar (ADR-0134). */
export function RenewRequest({ id }: { readonly id: string }) {
  const t = useTranslations('web.buyRequests.owner');
  const hydrated = useHydrated();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        type="button"
        size="sm"
        disabled={!hydrated || pending}
        aria-busy={pending}
        data-testid="wanted-renew"
        onClick={() =>
          startTransition(async () => {
            const result = await renewBuyRequestAction(id);
            setError(result.status === 'error' ? (result.message ?? null) : null);
          })
        }
      >
        {t('renew')}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
