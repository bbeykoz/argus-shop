import { LEGAL_SLUGS } from '@argus/types';
import { Badge, Button } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Section } from '../../../../components/page-shell';
import { Link } from '../../../../i18n/navigation';
import { DeleteAccountForm, ExportButton } from '../../../../components/privacy-forms';
import { PasswordResetButton } from '../../../../components/security-forms';
import { setMarketingConsentAction } from '../../../../server/actions/privacy';
import { api } from '../../../../server/api';
import { pageContext } from '../../../../server/context';
import { requireUser } from '../../../../server/require-user';

interface ConsentView {
  readonly type: 'TERMS' | 'PRIVACY_NOTICE' | 'MARKETING_CONSENT';
  readonly granted: boolean;
  readonly version: string | null;
  readonly decidedAt: string | null;
}

interface DataRequestView {
  readonly id: string;
  readonly type: 'EXPORT' | 'DELETION';
  readonly status: 'PENDING' | 'COMPLETED' | 'CANCELLED' | 'FAILED';
  readonly createdAt: string;
}

export default async function PrivacyPage() {
  const me = await requireUser('/account/privacy');
  const t = await getTranslations('web.privacy');
  const { date, config } = await pageContext();
  const [consents, requests] = await Promise.all([
    api<ConsentView[]>('/v1/me/consents'),
    api<DataRequestView[]>('/v1/me/data-requests'),
  ]);

  return (
    <>
      <Section title={t('consentsTitle')}>
        <ul className="flex flex-col divide-y divide-border" data-testid="consents">
          {(consents.ok ? consents.data : []).map((consent) => (
            <li
              key={consent.type}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div>
                <p className="text-sm font-medium">
                  {t(`documents.${consent.type}`)}{' '}
                  <Link
                    href={{
                      pathname: '/legal/[slug]',
                      params: { slug: LEGAL_SLUGS[consent.type] },
                    }}
                    className="text-xs font-normal text-primary underline-offset-4 hover:underline"
                  >
                    {t('read')}
                  </Link>
                </p>
                <p className="text-xs text-muted-foreground">
                  {consent.granted && consent.version && consent.decidedAt
                    ? t('accepted', { version: consent.version, date: date(consent.decidedAt) })
                    : t('notAccepted')}
                </p>
              </div>
              {consent.type === 'MARKETING_CONSENT' ? (
                <form action={setMarketingConsentAction.bind(null, !consent.granted)}>
                  <Button type="submit" variant="outline" size="sm">
                    {consent.granted ? t('revoke') : t('grant')}
                  </Button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title={t('exportTitle')}
        description={t('exportBody', { days: config.dataExportLinkDays })}
      >
        <ExportButton />
        {requests.ok && requests.data.length > 0 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t('history')}</h3>
            <ul className="flex flex-col gap-1 text-sm" data-testid="data-requests">
              {requests.data.map((request) => (
                <li key={request.id} className="flex flex-wrap items-center gap-2">
                  <span>{t(`requestType.${request.type}`)}</span>
                  <span className="text-muted-foreground">{date(request.createdAt)}</span>
                  <Badge tone={request.status === 'COMPLETED' ? 'trust' : 'neutral'}>
                    {t(`requestStatus.${request.status}`)}
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Section>

      {me.deletionScheduledFor ? null : (
        <Section
          title={t('deleteTitle')}
          description={t('deleteBody', { days: config.accountDeletionGraceDays })}
        >
          {me.hasPassword ? (
            <DeleteAccountForm twoFactor={me.twoFactorEnabled} />
          ) : (
            <div className="flex flex-col gap-3" data-testid="delete-needs-password">
              <p className="text-sm">{t('deleteNeedsPassword')}</p>
              <PasswordResetButton />
            </div>
          )}
        </Section>
      )}
    </>
  );
}
