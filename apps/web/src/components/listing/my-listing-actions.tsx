'use client';

import { Button, buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { Link } from '../../i18n/navigation';
import { IDLE } from '@argus/bff';
import type { ListingAction } from '../../lib/listing-actions';
import { listingTransitionAction, type TransitionName } from '../../server/actions/listings';

/** İlanlarım satırındaki işlemler. Düzenleme ve taslak yayını sihirbazda yapılır. */
export function MyListingActions({
  id,
  status,
  actions,
}: {
  readonly id: string;
  readonly status: string;
  readonly actions: readonly ListingAction[];
}) {
  const t = useTranslations('web.myListings.actions');
  // Taslak ve reddedilen ilan önizlemeden yayınlanır (eksikler orada gösterilir).
  const wizardPublish = status === 'DRAFT' || status === 'REJECTED';
  return (
    <div className="flex flex-wrap items-start gap-2">
      {actions.map((action) => {
        if (action === 'edit') {
          return (
            <Link
              key={action}
              href={{ pathname: '/post-listing/[id]', params: { id } }}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {t('edit')}
            </Link>
          );
        }
        if (action === 'publish' && wizardPublish) {
          return (
            <Link
              key={action}
              href={{ pathname: '/post-listing/[id]', params: { id }, query: { step: 'preview' } }}
              className={buttonVariants({ variant: 'trust', size: 'sm' })}
            >
              {t('publish')}
            </Link>
          );
        }
        return <ActionButton key={action} id={id} action={action} />;
      })}
    </div>
  );
}

function ActionButton({ id, action }: { readonly id: string; readonly action: TransitionName }) {
  const t = useTranslations('web.myListings.actions');
  const [state, formAction, pending] = useActionState(
    listingTransitionAction.bind(null, id, action),
    IDLE,
  );
  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (action === 'delete' && !window.confirm(t('confirmDelete'))) event.preventDefault();
      }}
      className="flex flex-col gap-1"
    >
      <Button
        type="submit"
        size="sm"
        variant={action === 'delete' ? 'danger' : action === 'renew' ? 'trust' : 'outline'}
        disabled={pending}
        aria-busy={pending}
        data-testid={`action-${action}`}
      >
        {t(action)}
      </Button>
      {state.status === 'error' && state.message ? (
        <p role="alert" className="max-w-56 text-xs text-danger">
          {state.message}
          {state.data?.quota ? (
            <>
              {' '}
              <Link href="/account/store" className="font-semibold underline">
                {t('quotaStore')}
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
    </form>
  );
}
