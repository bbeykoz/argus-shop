import { Alert, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../components/action-button';
import { ReasonAction } from '../../../../components/reason-action';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { questionDecisions } from '../../../../lib/questions';
import { marketSegment } from '../../../../lib/staff';
import { keepQuestionAction, removeQuestionAction } from '../../../../server/actions/questions';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadQuestionQueue } from '../../../../server/questions';

function pageNumber(value: unknown): number {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
}

/**
 * Şikâyet edilen sorular (MODERATOR, giydirme e3, ADR-0108), en eskisi önce. Karar satırda verilir:
 * yayında bırak, cevabıyla gizle veya yalnızca satıcının cevabını kaldır.
 */
export default async function QuestionsQueuePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/questions'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  const page = pageNumber((await searchParams).page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadQuestionQueue(access.market, page);
  const base = `/${marketSegment(access.market)}/questions`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.questions.title')}</h1>
        <p className="text-muted-foreground">{t('admin.questions.body')}</p>
      </div>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground" data-testid="question-queue-empty">
            {t('admin.questions.empty')}
          </p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="question-queue">
          {result.data.items.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-col gap-3 p-4" data-testid="question-queue-item">
                <p className="truncate font-semibold">{item.listingTitle}</p>
                <p className="text-sm text-muted-foreground">
                  {[
                    t('admin.questions.asker', {
                      name: item.asker ? (item.asker.name ?? '—') : t('admin.questions.removed'),
                    }),
                    t('admin.questions.seller', { name: item.seller.name ?? '—' }),
                    format.dateTime(item.createdAt),
                  ].join(' · ')}
                </p>
                <p lang={item.locale} className="whitespace-pre-line text-sm">
                  {item.text}
                </p>
                {item.answer ? (
                  <div className="rounded-md border-l-4 border-primary bg-muted p-3 text-sm">
                    <p className="text-xs font-semibold">{t('admin.questions.answer')}</p>
                    <p className="whitespace-pre-line">{item.answer}</p>
                  </div>
                ) : null}
                <div className="flex flex-col gap-1" data-testid="question-queue-reports">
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
                  {questionDecisions(item).map((decision) =>
                    decision === 'PUBLISH' ? (
                      <ActionButton
                        key={decision}
                        action={keepQuestionAction.bind(null, segment, item.id)}
                        label={t('admin.questions.decision.PUBLISH')}
                        variant="outline"
                        size="sm"
                        testId="question-decide-PUBLISH"
                      />
                    ) : (
                      <ReasonAction
                        key={decision}
                        action={removeQuestionAction.bind(null, segment, item.id, decision)}
                        label={t(`admin.questions.decision.${decision}`)}
                        variant="danger"
                        field="note"
                        fieldLabel={t(
                          decision === 'HIDE'
                            ? 'admin.questions.hideNote'
                            : 'admin.questions.removeNote',
                        )}
                        fieldHint={t(
                          decision === 'HIDE'
                            ? 'admin.questions.hideNoteHint'
                            : 'admin.questions.removeNoteHint',
                        )}
                        testId={`question-decide-${decision}`}
                      />
                    ),
                  )}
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
