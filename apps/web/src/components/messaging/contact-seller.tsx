'use client';

import { buttonVariants, Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE } from '@argus/bff';
import { Link } from '../../i18n/navigation';
import { startConversationAction } from '../../server/actions/messaging';
import { FormAlert, SubmitButton } from '../form-parts';

/**
 * İlan sayfasından satıcıya ilk ileti. Sohbet varsa iletiye eklenir; gönderince sohbete
 * gidilir. Oturum yoksa giriş bağlantısı.
 */
export function ContactSeller({
  listingId,
  loginHref,
}: {
  readonly listingId: string;
  readonly loginHref?: string;
}) {
  const t = useTranslations('web.messages');
  const [state, action] = useActionState(startConversationAction.bind(null, listingId), IDLE);
  if (loginHref) {
    return (
      <Link
        href={loginHref as never}
        className={buttonVariants({ variant: 'default' })}
        data-testid="contact-login"
      >
        {t('contactLogin')}
      </Link>
    );
  }
  const error = state.fields?.text;
  return (
    <form action={action} className="flex flex-col gap-2" data-testid="contact-seller">
      <Field id="contact-text" label={t('contactTitle')} error={error}>
        <Textarea
          name="text"
          rows={3}
          maxLength={2000}
          required
          defaultValue={state.values?.text ?? t('quick.available')}
          {...fieldAria('contact-text', error)}
        />
      </Field>
      <FormAlert state={state} />
      <SubmitButton>{t('contactSend')}</SubmitButton>
    </form>
  );
}

/**
 * "Teklif ver" (giydirme c, ürün sayfası): kısa bir ilk iletiyle sohbeti başlatır ve teklif
 * formu açık sohbete gider. Oturum yoksa giriş bağlantısı.
 */
export function MakeOffer({
  listingId,
  loginHref,
}: {
  readonly listingId: string;
  readonly loginHref?: string;
}) {
  const t = useTranslations('web.messages');
  const [state, action] = useActionState(startConversationAction.bind(null, listingId), IDLE);
  if (loginHref) {
    return (
      <Link
        href={loginHref as never}
        className={buttonVariants({ variant: 'outline', size: 'lg' })}
        data-testid="make-offer"
      >
        {t('offerTitle')}
      </Link>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="text" value={t('quick.offer')} />
      <input type="hidden" name="offer" value="1" />
      <FormAlert state={state} />
      <SubmitButton variant="outline" size="lg" data-testid="make-offer">
        {t('offerTitle')}
      </SubmitButton>
    </form>
  );
}
