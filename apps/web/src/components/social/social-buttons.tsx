'use client';

import { IDLE, type FormState } from '@argus/bff';
import type { SocialProviderName } from '@argus/types';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { socialStartAction } from '../../server/actions/social';
import { FormAlert, useHydrated } from '../form-parts';
import { SocialIcon } from './social-icon';

function ProviderButton({ provider }: { readonly provider: SocialProviderName }) {
  const t = useTranslations('web.auth.social');
  const { pending } = useFormStatus();
  const hydrated = useHydrated();
  return (
    <button
      type="submit"
      name="provider"
      value={provider}
      disabled={pending || !hydrated}
      data-testid={`social-${provider}`}
      className={`flex h-12 w-full items-center justify-center gap-3 rounded-xl border px-4 text-sm font-bold shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60 motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${
        provider === 'apple'
          ? 'border-black bg-black text-white'
          : 'border-[#747775] bg-white text-[#1f1f1f]'
      }`}
    >
      <SocialIcon provider={provider} />
      {t(`with.${provider}`)}
    </button>
  );
}

/** "Google ile devam et" / "Apple ile devam et" ve formdan ayıran çizgi. */
export function SocialButtons({
  providers,
  next,
  inviteCode,
}: {
  readonly providers: readonly SocialProviderName[];
  readonly next?: string;
  readonly inviteCode?: string;
}) {
  const t = useTranslations('web.auth.social');
  const [state, action] = useActionState<FormState, FormData>(socialStartAction, IDLE);
  if (providers.length === 0) return null;
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-2.5">
        <FormAlert state={state} />
        {next ? <input type="hidden" name="next" value={next} /> : null}
        {inviteCode ? <input type="hidden" name="inviteCode" value={inviteCode} /> : null}
        {providers.map((provider) => (
          <ProviderButton key={provider} provider={provider} />
        ))}
      </form>
      <div className="flex items-center gap-3 text-xs font-semibold text-muted-foreground">
        <span aria-hidden className="h-px flex-1 bg-border" />
        {t('or')}
        <span aria-hidden className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
