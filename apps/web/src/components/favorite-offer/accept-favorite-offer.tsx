'use client';

import type { FormState } from '@argus/bff';
import { IDLE } from '@argus/bff';
import { buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { Link } from '../../i18n/navigation';
import type { FavoriteOffer } from '../../lib/favorite-offer';
import { acceptFavoriteOfferAction } from '../../server/actions/favorite-offers';
import { FormAlert, SubmitButton } from '../form-parts';

/** Özel fiyatı kabul düğmesi; kabul edilmişse ödeme veya sohbet bağlantısı. */
export function AcceptFavoriteOffer({ offer }: { readonly offer: FavoriteOffer }) {
  const t = useTranslations('web.favoriteOffer');
  const [state, action] = useActionState(
    acceptFavoriteOfferAction.bind(null, offer.id),
    IDLE as FormState,
  );
  if (offer.accepted) {
    const { checkoutOfferId, conversationId } = offer.accepted;
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold">{t('accepted')}</p>
        {checkoutOfferId ? (
          <Link
            href={{ pathname: '/checkout/[offerId]', params: { offerId: checkoutOfferId } }}
            className={buttonVariants({ variant: 'trust' })}
            data-testid="favorite-offer-checkout"
          >
            {t('checkout')}
          </Link>
        ) : (
          <Link
            href={{ pathname: '/messages/[id]', params: { id: conversationId } }}
            className={buttonVariants({ variant: 'trust' })}
            data-testid="favorite-offer-chat"
          >
            {t('chat')}
          </Link>
        )}
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-2">
      <FormAlert state={state} />
      <SubmitButton variant="trust" data-testid="favorite-offer-accept">
        {offer.payable ? t('buy') : t('accept')}
      </SubmitButton>
    </form>
  );
}
