import { deviceLabel } from '@argus/types';
import { Badge, Button } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Section } from '../../../../components/page-shell';
import { SocialAccountsList } from '../../../../components/social/social-accounts';
import {
  PasswordResetButton,
  RecoveryCodesRegenerate,
  TotpDisable,
  TotpEnable,
} from '../../../../components/security-forms';
import { logoutAllAction, revokeSessionAction } from '../../../../server/actions/security';
import { api } from '../../../../server/api';
import { pageContext } from '../../../../server/context';
import { requireUser } from '../../../../server/require-user';
import { loadSocialAccounts } from '../../../../server/social';

interface SessionView {
  readonly id: string;
  readonly deviceName: string | null;
  readonly userAgent: string | null;
  readonly lastUsedAt: string;
  readonly current: boolean;
}

export default async function SecurityPage() {
  const me = await requireUser('/account/security');
  const t = await getTranslations('web.security');
  const { date, dateTime } = await pageContext();
  const [sessions, social] = await Promise.all([
    api<SessionView[]>('/v1/auth/sessions'),
    loadSocialAccounts(),
  ]);
  const recovery = me.twoFactorEnabled
    ? await api<{ remaining: number }>('/v1/me/2fa/totp/recovery-codes')
    : null;

  return (
    <>
      <Section title={t('sessions')} description={t('sessionsBody')}>
        <ul className="flex flex-col divide-y divide-border" data-testid="sessions">
          {(sessions.ok ? sessions.data : []).map((session) => (
            <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {session.deviceName ?? deviceLabel(session.userAgent) ?? t('unknownDevice')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t('lastUsed', { date: dateTime(session.lastUsedAt) })}
                </p>
              </div>
              {session.current ? (
                <Badge tone="trust">{t('current')}</Badge>
              ) : (
                <form action={revokeSessionAction.bind(null, session.id)}>
                  <Button type="submit" variant="outline" size="sm">
                    {t('revoke')}
                  </Button>
                </form>
              )}
            </li>
          ))}
        </ul>
        <form action={logoutAllAction}>
          <Button type="submit" variant="danger" size="sm">
            {t('revokeAll')}
          </Button>
        </form>
      </Section>

      <Section
        title={t('passwordTitle')}
        description={me.hasPassword ? t('passwordBody') : t('passwordMissing')}
      >
        <PasswordResetButton />
      </Section>

      {social && social.providers.length + social.items.length > 0 ? (
        <Section title={t('socialTitle')} description={t('socialBody')}>
          <SocialAccountsList
            hasPassword={social.hasPassword}
            rows={[
              ...new Set([...social.providers, ...social.items.map(({ provider }) => provider)]),
            ].map((provider) => {
              const linked = social.items.find((item) => item.provider === provider);
              return { provider, linkedAt: linked ? date(linked.createdAt) : null };
            })}
          />
        </Section>
      ) : null}

      <Section
        title={t('twoFactor')}
        description={me.twoFactorEnabled ? t('twoFactorOn') : t('twoFactorOff')}
      >
        {me.twoFactorEnabled ? (
          <div className="flex flex-col gap-4">
            <RecoveryCodesRegenerate remaining={recovery?.ok ? recovery.data.remaining : null} />
            <TotpDisable />
          </div>
        ) : (
          <TotpEnable />
        )}
      </Section>
    </>
  );
}
