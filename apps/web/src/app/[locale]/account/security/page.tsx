import { Badge, Button } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Section } from '../../../../components/page-shell';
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
  const { dateTime } = await pageContext();
  const sessions = await api<SessionView[]>('/v1/auth/sessions');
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
                  {session.deviceName ?? session.userAgent ?? t('unknownDevice')}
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

      <Section title={t('passwordTitle')} description={t('passwordBody')}>
        <PasswordResetButton />
      </Section>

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
