'use client';

import type { Currency, Locale } from '@argus/types';
import { buttonVariants, cn, Field, fieldAria, Input, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useRef, useState } from 'react';
import { IDLE } from '@argus/bff';
import { startConversationAction, startOfferAction } from '../../server/actions/messaging';
import type { ChatFacts } from '../../lib/quick-chat';
import { FormAlert, SubmitButton } from '../form-parts';
import { QuickQuestions } from './quick-questions';

/**
 * İlan sayfasından satıcıya ilk ileti. Sohbet varsa iletiye eklenir; gönderince sohbete
 * gidilir. Hazır soru dokununca metne yazılır; yanıtı ilandaysa orada görünür (ADR-0142). Oturum
 * yoksa giriş bağlantısı.
 */
export function ContactSeller({
  listingId,
  facts,
  locale,
  loginHref,
}: {
  readonly listingId: string;
  readonly facts: ChatFacts;
  readonly locale: Locale;
  readonly loginHref?: string;
}) {
  const t = useTranslations('web.messages');
  const [state, action] = useActionState(startConversationAction.bind(null, listingId), IDLE);
  const field = useRef<HTMLTextAreaElement>(null);
  if (loginHref) {
    return (
      <a
        href={loginHref}
        // Bulgarca metin iki satıra taşar: düğme uzar, yazı sıkışmaz.
        className={cn(buttonVariants(), 'h-auto min-h-10 py-2 text-center')}
        data-testid="contact-login"
      >
        {t('contactLogin')}
      </a>
    );
  }
  const error = state.fields?.text;
  return (
    <form action={action} className="flex flex-col gap-2" data-testid="contact-seller">
      <Field id="contact-text" label={t('contactTitle')} error={error}>
        <Textarea
          ref={field}
          name="text"
          rows={3}
          maxLength={2000}
          required
          defaultValue={state.values?.text ?? t('quick.available')}
          {...fieldAria('contact-text', error)}
        />
      </Field>
      <QuickQuestions
        facts={facts}
        locale={locale}
        onAsk={(text) => {
          if (!field.current) return;
          field.current.value = text;
          field.current.focus();
        }}
      />
      <FormAlert state={state} />
      <SubmitButton>{t('contactSend')}</SubmitButton>
    </form>
  );
}

/**
 * "Teklif ver" (giydirme c, ürün sayfası): düğme tutar alanını açar; tutar gönderilince sohbet
 * başlar ve teklif iletilir. Yalnızca bakıp vazgeçen alıcı satıcıya ileti göndermiş olmaz.
 * Oturum yoksa giriş bağlantısı.
 */
export function MakeOffer({
  listingId,
  currency,
  loginHref,
}: {
  readonly listingId: string;
  readonly currency: Currency;
  readonly loginHref?: string;
}) {
  const t = useTranslations('web.messages');
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(startOfferAction.bind(null, listingId, currency), IDLE);
  if (loginHref) {
    return (
      <a
        href={loginHref}
        className={buttonVariants({ variant: 'outline', size: 'lg' })}
        data-testid="make-offer"
      >
        {t('offerTitle')}
      </a>
    );
  }
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={buttonVariants({ variant: 'outline', size: 'lg' })}
        data-testid="make-offer"
      >
        {t('offerTitle')}
      </button>
    );
  }
  const error = state.fields?.amount;
  return (
    <form action={action} className="flex flex-col gap-2" data-testid="make-offer-form">
      <Field id="make-offer-amount" label={t('offerAmount')} error={error}>
        <Input
          name="amount"
          inputMode="decimal"
          required
          autoFocus
          defaultValue={state.values?.amount ?? ''}
          data-testid="make-offer-amount"
          {...fieldAria('make-offer-amount', error)}
        />
      </Field>
      <FormAlert state={state} />
      <SubmitButton variant="outline" size="lg" data-testid="make-offer-submit">
        {t('offerSubmit')}
      </SubmitButton>
    </form>
  );
}
