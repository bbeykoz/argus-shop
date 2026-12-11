import { Alert, Badge, Card } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { DecisionForm, TakedownForm } from '../../../../../components/phishing/forms';
import { NoAccess } from '../../../../../components/shell';
import { Link } from '../../../../../i18n/navigation';
import { isUuid } from '../../../../../lib/penalties';
import { marketSegment } from '../../../../../lib/staff';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';
import { loadPhishingDomain } from '../../../../../server/phishing';

/**
 * Şüpheli alan adı (RISK, ADR-0049): kaynaklar, DNS, bildirimler (bildirenin IP'si gösterilmez),
 * karar ve kaldırma takibi. Karar değiştirilebilir; her seferinde gerekçe zorunlu.
 */
export default async function PhishingDomainPage({
  params,
}: PageProps<'/[locale]/[market]/phishing/[id]'>) {
  const { market: segment, id } = await params;
  const access = await staffAccess(segment, 'RISK');
  if (!access.ok) return <NoAccess />;
  if (!isUuid(id)) notFound();
  const t = await getTranslations('admin.phishing');
  const format = await formatters(access.market);
  const result = await loadPhishingDomain(access.market, id);
  if (!result.ok) {
    if (result.error.status === 404) notFound();
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const d = result.data;

  return (
    <div className="flex flex-col gap-6" data-testid="phishing-detail">
      <div className="flex flex-col gap-1">
        <Link
          href={`/${marketSegment(access.market)}/phishing?status=${d.status}`}
          className="text-sm text-primary hover:underline"
        >
          {t('back')}
        </Link>
        <h1 className="text-2xl font-bold break-all">{d.display}</h1>
        {d.display !== d.domain ? (
          <p className="font-mono text-sm break-all text-muted-foreground">{d.domain}</p>
        ) : null}
        <div className="flex flex-wrap gap-2 text-sm">
          <Badge tone={d.status === 'CONFIRMED' ? 'primary' : 'neutral'}>
            {t(`status.${d.status}`)}
          </Badge>
          {d.sources.map((source) => (
            <Badge key={source} tone="neutral">
              {t(`sources.${source}`)}
            </Badge>
          ))}
          {d.lookalikeOf ? (
            <Badge tone="accent">{t('lookalikeOf', { domain: d.lookalikeOf })}</Badge>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">
          {t('seen', {
            first: format.dateTime(d.firstSeenAt),
            last: format.dateTime(d.lastSeenAt),
          })}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-2 text-sm">
            <h2 className="text-lg font-semibold">{t('dnsTitle')}</h2>
            {d.addresses.length > 0 ? (
              <ul className="font-mono">
                {d.addresses.map((address) => (
                  <li key={address}>{address}</li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">{t('dnsNone')}</p>
            )}
            {d.hasMx ? <p>{t('mx')}</p> : null}
          </Card>
          <Card className="flex flex-col gap-3 text-sm">
            <h2 className="text-lg font-semibold">{t('reportsTitle')}</h2>
            {d.reports.length === 0 ? (
              <p className="text-muted-foreground">{t('reportsEmpty')}</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {d.reports.map((report, index) => (
                  <li key={`${report.createdAt}-${index}`} className="flex flex-col gap-1">
                    <span className="font-mono break-all">{report.url}</span>
                    {report.note ? (
                      <span className="whitespace-pre-wrap break-words">{report.note}</span>
                    ) : null}
                    <span className="text-muted-foreground">
                      {[report.staff ? t('staffEntry') : null, format.dateTime(report.createdAt)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold">{t('decisionTitle')}</h2>
            {d.decidedAt ? (
              <div className="flex flex-col gap-1 text-sm">
                <p className="font-semibold">{t(`status.${d.status}`)}</p>
                <p>{t('decidedAt', { at: format.dateTime(d.decidedAt) })}</p>
                {d.decisionNote ? (
                  <p className="whitespace-pre-wrap break-words">{d.decisionNote}</p>
                ) : null}
              </div>
            ) : null}
            <DecisionForm market={segment} domainId={d.id} current={d.status} />
          </Card>
          {d.status === 'CONFIRMED' ? (
            <Card className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold">{t('takedownTitle')}</h2>
              <div className="flex flex-col gap-1 text-sm">
                <p className="font-semibold">{t(`takedown.${d.takedown}`)}</p>
                {d.takedownAt ? (
                  <p>{t('takedownAt', { at: format.dateTime(d.takedownAt) })}</p>
                ) : null}
                {d.takedownNote ? (
                  <p className="whitespace-pre-wrap break-words">{d.takedownNote}</p>
                ) : null}
              </div>
              <TakedownForm market={segment} domainId={d.id} />
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
