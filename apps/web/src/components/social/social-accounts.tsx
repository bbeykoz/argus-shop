'use client';

import { IDLE, type FormState } from '@argus/bff';
import type { SocialProviderName } from '@argus/types';
import { Badge } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { SOCIAL_LABELS } from '../../lib/social-cookie';
import { socialUnlinkAction } from '../../server/actions/social';
import { FormAlert, SubmitButton } from '../form-parts';
import { SocialIcon } from './social-icon';

export interface SocialRow {
  readonly provider: SocialProviderName;
  /** Biçimlenmiş bağlanma tarihi; bağlı değilse null. */
  readonly linkedAt: string | null;
}

/** Güvenlik sayfasındaki liste: hangi sağlayıcı bağlı, bağlantıyı kaldırma. */
export function SocialAccountsList({
  rows,
  hasPassword,
}: {
  readonly rows: readonly SocialRow[];
  readonly hasPassword: boolean;
}) {
  const t = useTranslations('web.security');
  const [state, action] = useActionState<FormState, FormData>(socialUnlinkAction, IDLE);
  return (
    <div className="flex flex-col gap-3">
      <FormAlert state={state} />
      <ul className="flex flex-col divide-y divide-border" data-testid="social-accounts">
        {rows.map(({ provider, linkedAt }) => (
          <li key={provider} className="flex flex-wrap items-center gap-3 py-3">
            <SocialIcon provider={provider} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{SOCIAL_LABELS[provider]}</p>
              {linkedAt ? (
                <p className="text-xs text-muted-foreground">
                  {t('socialSince', { date: linkedAt })}
                </p>
              ) : null}
            </div>
            {!linkedAt ? (
              <Badge tone="neutral">{t('socialNone')}</Badge>
            ) : hasPassword ? (
              <form action={action}>
                <input type="hidden" name="provider" value={provider} />
                <SubmitButton variant="outline" size="sm">
                  {t('socialUnlink')}
                </SubmitButton>
              </form>
            ) : (
              <Badge tone="trust">{t('socialLinked')}</Badge>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        {hasPassword ? t('socialHow') : t('socialPasswordFirst')}
      </p>
    </div>
  );
}
