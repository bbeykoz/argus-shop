import { buttonVariants } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import type { AskState, QuestionPage } from '../../lib/questions';
import { reportQuestionAction } from '../../server/actions/questions';
import { ReportForm } from '../reviews/report-form';
import { QuestionForm } from './question-form';

/**
 * İlanın Soru-Cevap bölümü (giydirme e3, ADR-0108, SSR): soru kutusu, yeniden eskiye sorular ve
 * satıcının cevabı. Satıcı kendi ilanında cevapsız sorunun altında cevap kutusunu görür.
 */
export async function Questions({
  page,
  listing,
  ask,
  isOwner,
  canAnswer,
  canReport,
  loginHref,
  limits,
  date,
}: {
  readonly page: QuestionPage;
  readonly listing: { readonly id: string; readonly slugParam: string };
  readonly ask: AskState;
  readonly isOwner: boolean;
  /** Yaptırımlı satıcı cevaplayamaz. */
  readonly canAnswer: boolean;
  readonly canReport: boolean;
  readonly loginHref: string | undefined;
  readonly limits: { readonly textMax: number; readonly answerMax: number };
  readonly date: (value: string) => string;
}) {
  const t = await getTranslations('web.questions');
  return (
    <div className="flex flex-col gap-5" data-testid="questions">
      {ask === 'ask' ? <QuestionForm kind="form" id={listing.id} max={limits.textMax} /> : null}
      {ask === 'login' && loginHref ? (
        <a
          href={loginHref}
          className={buttonVariants({ variant: 'outline', className: 'self-start' })}
          data-testid="question-login"
        >
          {t('login')}
        </a>
      ) : null}
      {ask === 'otherMarket' ? (
        <p className="text-sm text-muted-foreground">{t('otherMarket')}</p>
      ) : null}

      {page.items.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="questions-empty">
          {ask === 'ask' || ask === 'login' ? t('empty') : t('emptyOwner')}
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {page.items.map((question) => {
            const author = question.author ?? t('removed');
            return (
              <li key={question.id} className="question" data-testid="question-item">
                <span aria-hidden className="question-avatar">
                  {question.author ? [...author][0] : '–'}
                </span>
                <div className="flex min-w-0 flex-col gap-2">
                  <p className="text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground" data-testid="question-author">
                      {author}
                    </span>
                    {` · ${date(question.createdAt)}`}
                  </p>
                  <p
                    lang={question.locale}
                    className="whitespace-pre-line text-sm [overflow-wrap:anywhere]"
                    data-testid="question-text"
                  >
                    {question.text}
                  </p>
                  {question.answer ? (
                    <div className="question-answer" data-testid="question-answer">
                      <p className="text-xs font-semibold">
                        {t('answer')}
                        {question.answeredAt ? ` · ${date(question.answeredAt)}` : ''}
                      </p>
                      <p className="whitespace-pre-line text-sm [overflow-wrap:anywhere]">
                        {question.answer}
                      </p>
                    </div>
                  ) : isOwner && canAnswer ? (
                    <details>
                      <summary
                        className="cursor-pointer text-sm font-semibold text-primary hover:underline"
                        data-testid="question-answer-open"
                      >
                        {t('reply.open')}
                      </summary>
                      <div className="pt-2">
                        <QuestionForm kind="reply" id={question.id} max={limits.answerMax} />
                      </div>
                    </details>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t('waiting')}</p>
                  )}
                  {canReport ? (
                    <ReportForm subjectId={question.id} report={reportQuestionAction} />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {page.nextCursor ? (
        <Link
          href={{
            pathname: '/listing/[slug]',
            params: { slug: listing.slugParam },
            query: { questions: page.nextCursor },
            hash: 'tab-questions',
          }}
          prefetch={false}
          className={buttonVariants({ variant: 'outline', className: 'self-center' })}
          data-testid="questions-more"
        >
          {t('more')}
        </Link>
      ) : null}
    </div>
  );
}
