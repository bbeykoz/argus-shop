import { Alert, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../components/action-button';
import { ReasonAction } from '../../../../components/reason-action';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { marketSegment } from '../../../../lib/staff';
import {
  hideBuyRequestAction,
  keepBuyRequestAction,
} from '../../../../server/actions/buy-requests';
import { loadBuyRequestQueue } from '../../../../server/buy-requests';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';

function pageNumber(value: unknown): number {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
}

/** Şikâyet edilen alım ilanları (MODERATOR, ADR-0134), en eskisi önce. Karar satırda verilir. */
export default async function BuyRequestsQueuePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/buy-requests'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  const page = pageNumber((await searchParams).page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadBuyRequestQueue(access.market, page);
  const base = `/${marketSegment(access.market)}/buy-requests`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.buyRequests.title')}</h1>
        <p className="text-muted-foreground">{t('admin.buyRequests.body')}</p>
      </div>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground" data-testid="buy-request-queue-empty">
            {t('admin.buyRequests.empty')}
          </p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="buy-request-queue">
          {result.data.items.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-col gap-3 p-4" data-testid="buy-request-queue-item">
                <p lang={item.locale} className="font-semibold [overflow-wrap:anywhere]">
                  {item.title}
                </p>
                <p className="text-sm text-muted-foreground">
                  {`${t('admin.buyRequests.buyer', { name: item.buyer.name ?? '—' })} · ${format.dateTime(item.createdAt)}`}
                </p>
                {item.description ? (
                  <p lang={item.locale} className="whitespace-pre-line text-sm">
                    {item.description}
                  </p>
                ) : null}
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-medium">
                    {t('admin.questions.reports', { count: item.reports.length })}
                  </p>
                  <ul className="flex flex-col gap-1 text-sm">
                    {item.reports.map((report, index) => (
                      <li key={index}>
                        {t(`review.reportReasons.${report.reason}` as 'review.reportReasons.OTHER')}
                        {report.note ? ` — ${report.note}` : ''}
                        <span className="text-muted-foreground">
                          {' '}
                          · {format.dateTime(report.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex flex-wrap gap-3">
                  <ActionButton
                    action={keepBuyRequestAction.bind(null, segment, item.id)}
                    label={t('admin.buyRequests.decision.PUBLISH')}
                    variant="outline"
                    size="sm"
                    testId="buy-request-decide-PUBLISH"
                  />
                  <ReasonAction
                    action={hideBuyRequestAction.bind(null, segment, item.id)}
                    label={t('admin.buyRequests.decision.HIDE')}
                    variant="danger"
                    field="note"
                    fieldLabel={t('admin.buyRequests.hideNote')}
                    fieldHint={t('admin.buyRequests.hideNoteHint')}
                    testId="buy-request-decide-HIDE"
                  />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-4 text-sm font-medium">
        {page > 0 ? (
          <Link href={`${base}?page=${page - 1}`} className="text-primary hover:underline">
            {t('admin.reports.previous')}
          </Link>
        ) : null}
        {result.ok && result.data.nextPage !== null ? (
          <Link
            href={`${base}?page=${result.data.nextPage}`}
            className="text-primary hover:underline"
          >
            {t('admin.reports.next')}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
