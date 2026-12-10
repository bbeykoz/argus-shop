'use client';

import { LOCALES, type Locale } from '@argus/types';
import { Avatar, Button, Field, fieldAria, Input, Label, Select, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { LIMITS } from '../lib/limits';
import {
  removeAvatarAction,
  sendPhoneCodeAction,
  updateProfileAction,
  uploadAvatarAction,
  verifyPhoneAction,
  type PhoneSent,
} from '../server/actions/account';
import { FormAlert, SubmitButton, TextField } from './form-parts';

export function ProfileForm({
  displayName,
  bio,
  locale,
  showOnlineStatus,
}: {
  readonly displayName: string;
  readonly bio: string;
  readonly locale: Locale;
  readonly showOnlineStatus: boolean;
}) {
  const t = useTranslations('web.profile');
  const tLanguage = useTranslations('common.language');
  const [state, action] = useActionState<FormState, FormData>(updateProfileAction, IDLE);
  const bioError = state.fields?.bio;
  const localeError = state.fields?.locale;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormAlert state={state} />
      <TextField
        name="displayName"
        label={t('displayName')}
        state={state}
        defaultValue={displayName}
        required
        minLength={2}
        maxLength={50}
      />
      <Field id="field-bio" label={t('bio')} hint={t('bioHint')} error={bioError}>
        <Textarea
          name="bio"
          maxLength={500}
          defaultValue={state.values?.bio ?? bio}
          {...fieldAria('field-bio', bioError, true)}
        />
      </Field>
      <Field id="field-locale" label={t('language')} error={localeError}>
        <Select
          name="locale"
          defaultValue={state.values?.locale ?? locale}
          {...fieldAria('field-locale', localeError)}
        >
          {LOCALES.map((value) => (
            <option key={value} value={value}>
              {tLanguage(value)}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex flex-col gap-1">
        <div className="flex items-start gap-2">
          <input
            id="field-showOnlineStatus"
            type="checkbox"
            name="showOnlineStatus"
            defaultChecked={showOnlineStatus}
            aria-describedby="field-showOnlineStatus-hint"
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--argus-primary)]"
            data-testid="show-online-status"
          />
          <Label htmlFor="field-showOnlineStatus" className="font-normal leading-snug">
            {t('showOnlineStatus')}
          </Label>
        </div>
        <p id="field-showOnlineStatus-hint" className="text-xs text-muted-foreground">
          {t('showOnlineStatusHint')}
        </p>
      </div>
      <SubmitButton className="self-start">{t('save')}</SubmitButton>
    </form>
  );
}

export function AvatarForm({
  name,
  avatarUrl,
}: {
  readonly name: string;
  readonly avatarUrl: string | null;
}) {
  const t = useTranslations('web.profile');
  const [state, action] = useActionState<FormState, FormData>(uploadAvatarAction, IDLE);
  const error = state.fields?.avatar;
  const hint = t('avatarHint', { megabytes: LIMITS.avatarMegabytes });
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <Avatar name={name} src={avatarUrl} size={88} />
      <div className="flex flex-1 flex-col gap-3">
        <form action={action} className="flex flex-col gap-3">
          <FormAlert state={state} />
          <Field id="field-avatar" label={t('avatarTitle')} hint={hint} error={error}>
            <Input
              type="file"
              name="avatar"
              accept={LIMITS.avatarTypes}
              required
              className="h-auto py-2"
              {...fieldAria('field-avatar', error, hint)}
            />
          </Field>
          <SubmitButton variant="outline" className="self-start">
            {t('avatarChange')}
          </SubmitButton>
        </form>
        {avatarUrl ? (
          <form action={removeAvatarAction}>
            <Button type="submit" variant="link" className="px-0 text-danger">
              {t('avatarRemove')}
            </Button>
          </form>
        ) : null}
      </div>
    </div>
  );
}

export function PhoneForms() {
  const t = useTranslations('web.phone');
  const [sent, send] = useActionState<FormState<PhoneSent>, FormData>(sendPhoneCodeAction, IDLE);
  const [verified, verify] = useActionState<FormState, FormData>(verifyPhoneAction, IDLE);

  if (verified.status === 'success') return <FormAlert state={verified} />;
  return (
    <div className="flex flex-col gap-6">
      <form action={send} className="flex flex-col gap-4">
        <FormAlert state={sent} />
        <TextField
          name="phone"
          type="tel"
          label={t('phone')}
          hint={t('phoneHint')}
          state={sent}
          autoComplete="tel"
          required
        />
        <SubmitButton variant={sent.data ? 'outline' : 'default'} className="self-start">
          {t('send')}
        </SubmitButton>
      </form>
      {sent.data ? (
        <form action={verify} className="flex flex-col gap-4">
          <FormAlert state={verified} />
          <TextField
            name="code"
            label={t('code')}
            state={verified}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
            autoFocus
          />
          <SubmitButton className="self-start">{t('verify')}</SubmitButton>
        </form>
      ) : null}
    </div>
  );
}
