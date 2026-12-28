import { getMarketConfig } from '@argus/config';
import { Alert, Badge, buttonVariants, Card } from '@argus/ui';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../components/action-button';
import { ViewNav } from '../../../../components/finance/view-nav';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import {
  previewLocale,
  weekdayDate,
  weekParts,
  type NewsletterStatus,
} from '../../../../lib/newsletter';
import { marketSegment } from '../../../../lib/staff';
import { sendNewsletterTestAction } from '../../../../server/actions/newsletter';
import { staffAccess } from '../../../../server/guard';
import { loadNewsletter, loadNewsletterPreview } from '../../../../server/newsletter';

const TONES: Record<NewsletterStatus, 'trust' | 'accent' | 'neutral'> = {
  SENT: 'trust',
  SENDING: 'accent',
  SKIPPED: 'neutral',
};

/** Haftalık bülten (ADMIN, rakip 3a, ADR-0122): durum, önizleme, deneme e-postası, geçmiş. */
export default async function NewsletterPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/newsletter'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'ADMIN');
  if (!access.ok) return <NoAccess />;
  const config = getMarketConfig(access.market);
  const locale = previewLocale(
    (await searchParams).locale,
    config.supportedLocales,
    config.defaultLocale,
  );
  const t = await getTranslations('admin.newsletter');
  const tLanguage = await getTranslations('common.language');
  const format = await getFormatter();
  const [overview, preview] = await Promise.all([
    loadNewsletter(access.market),
    loadNewsletterPreview(access.market, locale),
  ]);
  const market = marketSegment(access.market);
  const base = `/${market}/newsletter`;

  return (
    <div className="flex flex-col gap-6" data-testid="newsletter">
      <div>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('body')}</p>
      </div>
      {!overview.ok ? (
        <Alert tone="danger">{overview.error.message}</Alert>
      ) : (
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <p className="flex flex-wrap items-center gap-2">
              <Badge tone={overview.data.enabled ? 'trust' : 'neutral'}>
                {t(overview.data.enabled ? 'on' : 'off')}
              </Badge>
              <span className="font-semibold">
                {t('schedule', {
                  day: format.dateTime(weekdayDate(overview.data.weekday), {
                    weekday: 'long',
                    timeZone: 'UTC',
                  }),
                  hour: overview.data.hour,
                })}
              </span>
            </p>
            <p className="text-sm text-muted-foreground" data-testid="newsletter-recipients">
              {t('recipients', { count: overview.data.recipients })}
            </p>
          </div>
          <Link
            href={`/${market}/settings/newsletter`}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('settings')}
          </Link>
        </Card>
      )}

      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">{t('preview.title')}</h2>
            <p className="text-sm text-muted-foreground">{t('preview.hint')}</p>
          </div>
          <ViewNav
            label={t('preview.languages')}
            items={config.supportedLocales.map((value) => ({
              key: value,
              href: `${base}?locale=${value}`,
              label: tLanguage(value),
              current: value === locale,
            }))}
          />
        </div>
        {!preview.ok ? (
          <Alert tone="danger">{preview.error.message}</Alert>
        ) : (
          <>
            {overview.ok && preview.data.items < overview.data.minItems ? (
              <Alert tone="warning">
                {t('preview.thin', { items: preview.data.items, min: overview.data.minItems })}
              </Alert>
            ) : null}
            <p className="font-medium" data-testid="newsletter-subject">
              {t('preview.subject', { subject: preview.data.subject })}
            </p>
            {/* Boş sandbox: önizlemede betik, form ve gezinme yok. */}
            <iframe
              title={t('preview.frame')}
              srcDoc={preview.data.html}
              sandbox=""
              className="h-[70vh] w-full rounded-lg border border-border bg-white"
              data-testid="newsletter-frame"
            />
            <ActionButton
              action={sendNewsletterTestAction.bind(null, market, locale)}
              label={t('test')}
              variant="outline"
              testId="newsletter-test"
            />
          </>
        )}
      </Card>

      {overview.ok ? (
        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold">{t('issues.title')}</h2>
          {overview.data.issues.length === 0 ? (
            <p className="text-muted-foreground">{t('issues.empty')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {overview.data.issues.map((issue) => (
                <li key={issue.week} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium">{t('issues.week', weekParts(issue.week))}</span>
                  <Badge tone={TONES[issue.status]}>{t(`status.${issue.status}`)}</Badge>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {t('issues.summary', { items: issue.items, sent: issue.sent })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}
    </div>
  );
}
