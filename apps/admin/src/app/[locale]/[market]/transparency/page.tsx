import { getMarketConfig } from '@argus/config';
import { Alert, Button, Card, cn, Input } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { CountTable, type CountRow } from '../../../../components/transparency/count-table';
import { ExportButton } from '../../../../components/transparency/export-button';
import { Link } from '../../../../i18n/navigation';
import {
  DSA_NOTICE_REASONS,
  PENALTY_LEVELS,
  PENALTY_REASONS,
  REJECT_CODES,
} from '../../../../lib/penalties';
import { marketSegment } from '../../../../lib/staff';
import {
  localDay,
  PRESETS,
  presetRange,
  REPORT_KINDS,
  sum,
  transparencyHref,
} from '../../../../lib/transparency';
import { exportTransparencyAction } from '../../../../server/actions/transparency';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadTransparency } from '../../../../server/transparency';

/**
 * DSA şeffaflık raporu (MODERATOR, ADMIN; md. 15 ve 24, ADR-0065): dönem kısayolları (yarıyıl,
 * yıl) ve serbest aralık, özet kartları, bölüm tabloları ve Excel indirme. Sayılar dönemde açılan
 * kayıtların bugünkü durumudur; yayımlanacak olan indirilen dosyadır.
 */
export default async function TransparencyPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/transparency'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadTransparency(access.market, query);
  const base = `/${marketSegment(access.market)}/transparency`;

  const header = (
    <div>
      <h1 className="text-2xl font-bold">{t('admin.transparency.title')}</h1>
      <p className="text-muted-foreground">{t('admin.transparency.body')}</p>
    </div>
  );
  if (!result.ok) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Alert tone="danger">{result.error.message}</Alert>
      </div>
    );
  }
  const r = result.data;
  const today = localDay(new Date(), getMarketConfig(access.market).timeZone);
  const number = (value: number) => format.number(value);
  const hours = (value: number | null) =>
    value === null
      ? t('admin.transparency.noData')
      : t('admin.transparency.hours', { count: value });
  const noData = t('admin.transparency.noData');

  const tiles = [
    {
      key: 'activeRecipients',
      value:
        r.activeRecipients.averageMonthly === null
          ? noData
          : number(r.activeRecipients.averageMonthly),
      hint: t('admin.transparency.activeHint', { days: r.activeRecipients.days }),
    },
    { key: 'noticesTotal', value: number(r.notices.total) },
    { key: 'noticesMedianHours', value: hours(r.notices.medianHours) },
    {
      key: 'listingRejections',
      value: number(sum(Object.values(r.ownInitiative.listingRejections))),
    },
    {
      key: 'automatedFlags',
      value: number(sum(Object.values(r.ownInitiative.automatedFlags).map((f) => f.total))),
    },
    { key: 'penaltiesTotal', value: number(r.penalties.total) },
    { key: 'appealsTotal', value: number(r.appeals.total) },
  ] as const;

  const noticeRows: CountRow[] = DSA_NOTICE_REASONS.map((reason) => {
    const row = r.notices.byReason[reason];
    return {
      key: reason,
      label: t(`dsa.reasons.${reason}`),
      values: [row.total, row.removed, row.noAction, row.open],
    };
  });
  const reasonLabel = {
    listings: (reason: string) =>
      t(`listing.reports.reasons.${reason}` as 'listing.reports.reasons.OTHER'),
    messages: (reason: string) =>
      t(`web.messages.reasons.${reason}` as 'web.messages.reasons.OTHER'),
    reviews: (reason: string) =>
      t(`review.reportReasons.${reason}` as 'review.reportReasons.OTHER'),
    questions: (reason: string) =>
      t(`review.reportReasons.${reason}` as 'review.reportReasons.OTHER'),
    buyRequests: (reason: string) =>
      t(`review.reportReasons.${reason}` as 'review.reportReasons.OTHER'),
  } as const;
  const reportRows: CountRow[] = REPORT_KINDS.flatMap((kind) =>
    Object.entries(r.userReports[kind]).map(([reason, row]) => ({
      key: `${kind}-${reason}`,
      label: `${t(`admin.transparency.reportKinds.${kind}`)} · ${reasonLabel[kind](reason)}`,
      values: [row.total, row.actioned, row.dismissed, row.open],
    })),
  );
  const rejectionRows: CountRow[] = REJECT_CODES.map((code) => ({
    key: code,
    label: t(`listing.rejectReasons.${code}`),
    values: [r.ownInitiative.listingRejections[code] ?? 0],
  }));
  const flagRows: CountRow[] = Object.entries(r.ownInitiative.automatedFlags).map(
    ([source, row]) => ({
      key: source,
      label: t(`moderation.flagSources.${source}` as 'moderation.flagSources.TEXT'),
      values: [row.total, row.confirmed, row.cleared, row.open],
    }),
  );
  const reviewRows: CountRow[] = [
    {
      key: 'held',
      label: t('admin.transparency.metrics.reviewsHeld'),
      values: [r.ownInitiative.reviewsHeld],
    },
    {
      key: 'hidden',
      label: t('admin.transparency.metrics.reviewsHidden'),
      values: [r.ownInitiative.reviewsHidden],
    },
    {
      key: 'questionsHidden',
      label: t('admin.transparency.metrics.questionsHidden'),
      values: [r.ownInitiative.questionsHidden],
    },
    {
      key: 'buyRequestsHidden',
      label: t('admin.transparency.metrics.buyRequestsHidden'),
      values: [r.ownInitiative.buyRequestsHidden],
    },
  ];
  const levelRows: CountRow[] = PENALTY_LEVELS.map((level) => {
    const row = r.penalties.byLevel[level];
    return {
      key: level,
      label: t(`penalties.levels.${level}`),
      values: [row.moderator + row.automated, row.moderator, row.automated],
    };
  });
  const penaltyReasonRows: CountRow[] = PENALTY_REASONS.map((reason) => ({
    key: reason,
    label: t(`penalties.reasons.${reason}`),
    values: [r.penalties.byReason[reason]],
  }));
  const appealRows: CountRow[] = [
    {
      key: 'upheld',
      label: t('admin.transparency.metrics.appealsUpheld'),
      values: [r.appeals.upheld],
    },
    {
      key: 'revoked',
      label: t('admin.transparency.metrics.appealsRevoked'),
      values: [r.appeals.revoked],
    },
    {
      key: 'pending',
      label: t('admin.transparency.metrics.appealsPending'),
      values: [r.appeals.pending],
    },
  ];
  const col = (key: string) =>
    t(`admin.transparency.columns.${key}` as 'admin.transparency.columns.total');

  return (
    <div className="flex flex-col gap-6" data-testid="transparency">
      {header}

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-3" data-testid="transparency-filters">
          <nav className="flex flex-wrap gap-1" aria-label={t('admin.transparency.presets.label')}>
            {PRESETS.map((preset) => {
              const range = presetRange(preset, today);
              const active = range.from === r.from && range.to === r.to;
              return (
                <Link
                  key={preset}
                  href={transparencyHref(base, range)}
                  aria-current={active ? 'true' : undefined}
                  className={cn(
                    'rounded-md px-3 py-2 text-sm font-medium',
                    active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
                  )}
                  data-testid={`transparency-preset-${preset}`}
                >
                  {t(`admin.transparency.presets.${preset}`)}
                </Link>
              );
            })}
          </nav>
          <form method="get" className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {t('admin.transparency.from')}
              <Input type="date" name="from" defaultValue={r.from} className="w-40" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {t('admin.transparency.to')}
              <Input type="date" name="to" defaultValue={r.to} className="w-40" />
            </label>
            <Button type="submit" variant="outline">
              {t('admin.transparency.apply')}
            </Button>
          </form>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold" data-testid="transparency-period">
            {t('admin.transparency.period', { from: format.day(r.from), to: format.day(r.to) })}
          </p>
          <ExportButton
            action={exportTransparencyAction.bind(null, segment, r.from, r.to)}
            label={t('admin.transparency.export')}
          />
        </div>
        <p className="text-xs text-muted-foreground">{t('admin.transparency.publishNote')}</p>
      </Card>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => (
          <li key={tile.key}>
            <Card className="flex h-full flex-col gap-1 p-4" data-testid={`tile-${tile.key}`}>
              <span className="text-sm text-muted-foreground">
                {t(`admin.transparency.metrics.${tile.key}`)}
              </span>
              <span className="text-2xl font-semibold" data-testid={`tile-${tile.key}-value`}>
                {tile.value}
              </span>
              {'hint' in tile ? (
                <span className="text-xs text-muted-foreground">{tile.hint}</span>
              ) : null}
            </Card>
          </li>
        ))}
      </ul>

      <CountTable
        title={t('admin.transparency.sections.notices.title')}
        description={t('admin.transparency.sections.notices.body')}
        columns={[col('reason'), col('total'), col('removed'), col('noAction'), col('open')]}
        rows={noticeRows}
        number={number}
        empty={noData}
        footer={t('admin.transparency.noticesFooter', {
          hours: hours(r.notices.medianHours),
          count: r.notices.withPenalty,
        })}
        testId="transparency-notices"
      />

      <CountTable
        title={t('admin.transparency.sections.reports.title')}
        description={t('admin.transparency.sections.reports.body')}
        columns={[col('reason'), col('total'), col('actioned'), col('dismissed'), col('open')]}
        rows={reportRows}
        number={number}
        empty={noData}
        testId="transparency-reports"
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <CountTable
          title={t('admin.transparency.sections.rejections.title')}
          description={t('admin.transparency.sections.rejections.body')}
          columns={[col('reason'), col('total')]}
          rows={rejectionRows}
          number={number}
          empty={noData}
          testId="transparency-rejections"
        />
        <div className="flex flex-col gap-6">
          <CountTable
            title={t('admin.transparency.sections.flags.title')}
            description={t('admin.transparency.sections.flags.body')}
            columns={[col('code'), col('total'), col('confirmed'), col('cleared'), col('open')]}
            rows={flagRows}
            number={number}
            empty={noData}
            testId="transparency-flags"
          />
          <CountTable
            title={t('admin.transparency.sections.reviews.title')}
            columns={[col('metric'), col('total')]}
            rows={reviewRows}
            number={number}
            empty={noData}
            testId="transparency-reviews"
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <CountTable
          title={t('admin.transparency.sections.levels.title')}
          description={t('admin.transparency.sections.levels.body')}
          columns={[col('code'), col('total'), col('moderator'), col('automated')]}
          rows={levelRows}
          number={number}
          empty={noData}
          footer={t('admin.transparency.revokedFooter', { count: r.penalties.revoked })}
          testId="transparency-levels"
        />
        <CountTable
          title={t('admin.transparency.sections.penaltyReasons.title')}
          columns={[col('reason'), col('total')]}
          rows={penaltyReasonRows}
          number={number}
          empty={noData}
          testId="transparency-penalty-reasons"
        />
      </div>

      <CountTable
        title={t('admin.transparency.sections.appeals.title')}
        description={t('admin.transparency.sections.appeals.body')}
        columns={[col('metric'), col('total')]}
        rows={appealRows}
        number={number}
        empty={noData}
        footer={t('admin.transparency.appealsFooter', { hours: hours(r.appeals.medianHours) })}
        testId="transparency-appeals"
      />
    </div>
  );
}
