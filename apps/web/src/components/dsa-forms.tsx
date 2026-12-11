'use client';

import { Alert, Field, fieldAria, Input, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useEffect, useState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { nameRequired } from '../lib/dsa';
import { confirmDsaNoticeAction, submitDsaNoticeAction } from '../server/actions/dsa';
import { useFragmentToken } from './auth-forms';
import { FormAlert, SubmitButton } from './form-parts';

/**
 * Yasa dışı içerik bildirimi (DSA md. 16): ilan, sebep, gerekçeli açıklama, ad ve e-posta (çocuk
 * güvenliğinde ad isteğe bağlı), iyi niyet beyanı. Giriş gerektirmez; oturum açıksa ad ve
 * e-posta önceden dolar ve değiştirilebilir.
 */
export function DsaNoticeForm({
  listing,
  reasons,
  name,
  email,
}: {
  readonly listing: string;
  readonly reasons: readonly { readonly value: string; readonly label: string }[];
  readonly name: string;
  readonly email: string;
}) {
  const t = useTranslations('web.dsa.form');
  const [state, action] = useActionState(submitDsaNoticeAction, IDLE as FormState);
  const values = state.values ?? {};
  const [reason, setReason] = useState(values.reason ?? '');
  if (state.status === 'success') {
    return (
      <Alert tone="success" data-testid="dsa-sent">
        {state.message}
      </Alert>
    );
  }
  const errors = state.fields ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" data-testid="dsa-form">
      <Field id="dsa-listing" label={t('listing')} hint={t('listingHint')} error={errors.listing}>
        <Input
          name="listing"
          required
          defaultValue={values.listing ?? listing}
          {...fieldAria('dsa-listing', errors.listing, t('listingHint'))}
          data-testid="dsa-listing"
        />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t('reason')}</legend>
        {reasons.map((option) => (
          <label key={option.value} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="reason"
              value={option.value}
              required
              checked={reason === option.value}
              onChange={() => setReason(option.value)}
              data-testid={`dsa-reason-${option.value}`}
            />
            {option.label}
          </label>
        ))}
        {errors.reason ? (
          <p role="alert" className="text-xs font-medium text-danger">
            {errors.reason}
          </p>
        ) : null}
      </fieldset>
      <Field
        id="dsa-explanation"
        label={t('explanation')}
        hint={t('explanationHint')}
        error={errors.explanation}
      >
        <Textarea
          name="explanation"
          rows={6}
          minLength={30}
          maxLength={5000}
          required
          defaultValue={values.explanation}
          {...fieldAria('dsa-explanation', errors.explanation, t('explanationHint'))}
          data-testid="dsa-explanation"
        />
      </Field>
      <Field
        id="dsa-name"
        label={reason && !nameRequired(reason) ? t('nameOptional') : t('name')}
        error={errors.name}
      >
        <Input
          name="name"
          autoComplete="name"
          required={!reason || nameRequired(reason)}
          maxLength={100}
          defaultValue={values.name ?? name}
          {...fieldAria('dsa-name', errors.name)}
          data-testid="dsa-name"
        />
      </Field>
      <Field id="dsa-email" label={t('email')} hint={t('emailHint')} error={errors.email}>
        <Input
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          defaultValue={values.email ?? email}
          {...fieldAria('dsa-email', errors.email, t('emailHint'))}
          data-testid="dsa-email"
        />
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="goodFaith" required data-testid="dsa-good-faith" />
        <span>{t('goodFaith')}</span>
      </label>
      {errors.goodFaith ? (
        <p role="alert" className="text-xs font-medium text-danger">
          {errors.goodFaith}
        </p>
      ) : null}
      <FormAlert state={state} />
      <SubmitButton data-testid="dsa-submit">{t('submit')}</SubmitButton>
    </form>
  );
}

/** E-postadaki doğrulama bağlantısı (#token=…): bildirim kuyruğa girer. */
export function DsaConfirm() {
  const t = useTranslations('web.dsa.confirm');
  const token = useFragmentToken();
  const [state, setState] = useState<FormState>(IDLE);
  useEffect(() => {
    if (!token) return;
    let active = true;
    void confirmDsaNoticeAction(token).then((result) => {
      if (active) setState(result);
    });
    return () => {
      active = false;
    };
  }, [token]);

  if (token === null) return <Alert tone="danger">{t('missing')}</Alert>;
  if (token === undefined || state.status === 'idle') {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('verifying')}
      </p>
    );
  }
  return (
    <div data-testid={`dsa-confirm-${state.status}`}>
      <FormAlert state={state} />
    </div>
  );
}
