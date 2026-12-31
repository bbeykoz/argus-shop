'use client';

import { Alert, Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { useRouter } from '../../i18n/navigation';
import { garageListingAction } from '../../server/actions/garage';

/** Kayıttan ilana: bilgileri ve tahmini fiyatı dolu taslak açılır, sihirbaz fotoğraf adımıyla başlar. */
export function GarageActions({
  id,
  listingId,
  draft,
}: {
  readonly id: string;
  readonly listingId: string | null;
  /** Açık ilanı henüz taslak. */
  readonly draft: boolean;
}) {
  const t = useTranslations('web.garage');
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const open = () =>
    start(async () => {
      const result = await garageListingAction(id);
      const listing = result.data?.id;
      if (result.status === 'error' || !listing) {
        setError(result.message ?? t('failed'));
        return;
      }
      router.push({
        pathname: '/post-listing/[id]',
        params: { id: listing },
        query: { step: 'details' },
      });
    });

  return (
    <>
      {error ? (
        <Alert tone="danger" className="w-full">
          {error}
        </Alert>
      ) : null}
      <Button disabled={pending} aria-busy={pending} onClick={open} data-testid="garage-sell">
        {t(listingId ? (draft ? 'continueListing' : 'openListing') : 'sell')}
      </Button>
    </>
  );
}
