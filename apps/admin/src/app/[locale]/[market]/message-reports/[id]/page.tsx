import { decodeId } from '@argus/types';
import { Alert, Badge, Card, cn } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../../components/action-button';
import { NoAccess } from '../../../../../components/shell';
import { Link } from '../../../../../i18n/navigation';
import { partyName, type MessageParty, type ReportedMessage } from '../../../../../lib/moderation';
import { marketSegment } from '../../../../../lib/staff';
import { resolveMessageReportAction } from '../../../../../server/actions/moderation';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';
import { loadMessageReport } from '../../../../../server/moderation';

/**
 * Mesaj şikâyeti incelemesi (MODERATOR, ADR-0029): taraflar, ilan, sohbetin son iletileri ve
 * karar. Sayfanın açılması denetim kaydına yazılır.
 */
export default async function MessageReportPage({
  params,
}: PageProps<'/[locale]/[market]/message-reports/[id]'>) {
  const { market: segment, id } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  if (decodeId(id)?.market !== access.market) notFound();
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadMessageReport(access.market, id);
  if (!result.ok) {
    if (result.error.status === 404) notFound();
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const report = result.data;
  const base = `/${marketSegment(access.market)}`;
  const reporter = report.reporterSide === 'BUYER' ? report.buyer : report.seller;
  const reported = report.reporterSide === 'BUYER' ? report.seller : report.buyer;
  const name = (party: MessageParty) => partyName(party) ?? t('admin.messageReports.deletedUser');

  const content = (message: ReportedMessage) => {
    if (message.redacted) {
      return <span className="italic opacity-80">{t('web.messages.redacted')}</span>;
    }
    if (message.kind === 'OFFER' && message.offer) {
      return t('admin.messageReports.offer', {
        amount: format.money(message.offer.amount) ?? '',
        status: t(
          `web.messages.offerStatus.${message.offer.status}` as 'web.messages.offerStatus.PENDING',
        ),
      });
    }
    if (message.kind === 'PHOTO' && message.photo) {
      return (
        <a href={message.photo.full} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element -- imzalı, süreli adres */}
          <img src={message.photo.thumb} alt="" className="max-h-48 rounded-md" />
        </a>
      );
    }
    if (message.kind === 'SYSTEM') {
      return (
        <span className="text-muted-foreground">
          {message.systemCode
            ? t(`web.messages.system.${message.systemCode}` as 'web.messages.system.offerAccepted')
            : null}
        </span>
      );
    }
    return <span className="whitespace-pre-wrap break-words">{message.body}</span>;
  };

  return (
    <div className="flex flex-col gap-6" data-testid="message-report">
      <div className="flex flex-col gap-1">
        <Link href={`${base}/message-reports`} className="text-sm text-primary hover:underline">
          {t('admin.messageReports.back')}
        </Link>
        <h1 className="text-2xl font-bold">{t('admin.messageReports.detailTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('admin.messageReports.auditNotice')}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('admin.messageReports.conversation')}</h2>
          {report.messages.length === 0 ? (
            <p className="text-muted-foreground">{t('admin.messageReports.noMessages')}</p>
          ) : (
            <ol className="flex flex-col gap-2" data-testid="report-messages">
              {report.messages.map((message) => {
                const isReported = message.id === report.reportedMessageId;
                return (
                  <li
                    key={message.id}
                    className={cn(
                      'flex flex-col gap-1 rounded-md border p-2 text-sm',
                      isReported ? 'border-danger bg-danger/5' : 'border-border',
                    )}
                    data-reported={isReported || undefined}
                  >
                    <span className="text-xs text-muted-foreground">
                      {[
                        message.side
                          ? name(message.side === 'BUYER' ? report.buyer : report.seller)
                          : t('admin.messageReports.system'),
                        format.dateTime(message.createdAt),
                        isReported ? t('admin.messageReports.reportedMessage') : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {content(message)}
                    {message.warnings.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {message.warnings.map((warning) => (
                          <Badge key={warning} tone="neutral">
                            {t(
                              `admin.messageReports.warnings.${warning}` as 'admin.messageReports.warnings.iban',
                            )}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </Card>

        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-2 text-sm">
            <dl className="grid gap-2">
              <dt className="text-muted-foreground">{t('admin.messageReports.reason')}</dt>
              <dd>
                <Badge tone="accent">{t(`web.messages.reasons.${report.reason}`)}</Badge>
              </dd>
              <dt className="text-muted-foreground">{t('admin.messageReports.note')}</dt>
              <dd className="whitespace-pre-wrap break-words">
                {report.note ?? t('admin.messageReports.noNote')}
              </dd>
              <dt className="text-muted-foreground">{t('admin.messageReports.reporterLabel')}</dt>
              <dd>
                {name(reporter)} · {t(`admin.messageReports.side.${report.reporterSide}`)}
              </dd>
              <dt className="text-muted-foreground">{t('admin.messageReports.reportedLabel')}</dt>
              <dd data-testid="reported-party">
                {name(reported)} · {t(`common.market.${reported.market}`)}
              </dd>
              <dt className="text-muted-foreground">{t('admin.messageReports.listing')}</dt>
              <dd>
                {report.listing ? (
                  <Link
                    href={`${base}/moderation/${decodeId(report.listing.id)?.uuid ?? ''}`}
                    className="text-primary hover:underline"
                  >
                    {report.listing.title}
                  </Link>
                ) : (
                  t('admin.messageReports.listingGone')
                )}
              </dd>
              <dt className="text-muted-foreground">{t('admin.messageReports.createdAt')}</dt>
              <dd>{format.dateTime(report.createdAt)}</dd>
            </dl>
          </Card>

          <Card className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold">{t('admin.messageReports.decision')}</h2>
            {report.status === 'OPEN' ? (
              <>
                <ActionButton
                  action={resolveMessageReportAction.bind(null, segment, report.id, 'DISMISS')}
                  label={t('admin.messageReports.dismiss')}
                  hint={t('admin.messageReports.dismissHint')}
                  variant="outline"
                  testId="message-report-dismiss"
                />
                <ActionButton
                  action={resolveMessageReportAction.bind(null, segment, report.id, 'RESTRICT')}
                  label={t('admin.messageReports.restrict')}
                  hint={t('admin.messageReports.restrictHint')}
                  variant="danger"
                  testId="message-report-restrict"
                />
              </>
            ) : (
              <p className="text-sm" data-testid="message-report-status">
                {t(`admin.messageReports.statuses.${report.status}`)}
                {report.handledAt ? ` · ${format.dateTime(report.handledAt)}` : ''}
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
