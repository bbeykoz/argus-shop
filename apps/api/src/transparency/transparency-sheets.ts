import { formatDate, type Translator } from '@argus/i18n';
import type { Locale } from '@argus/types';
import type { CellValue, Column, Sheet } from '../finance-reports/xlsx.js';
import {
  AUTOMATED_SOURCES,
  NOTICE_REASONS,
  PENALTY_LEVELS,
  PENALTY_REASONS,
  REJECT_CODES,
  REPORT_KINDS,
  REPORT_REASONS,
  type TransparencyReport,
} from './transparency-report.js';

type Key = Parameters<Translator>[0];

/**
 * Şeffaflık raporunun xlsx sayfaları (ADR-0065): özet, DSA bildirimleri, kullanıcı şikâyetleri,
 * kendi girişimimizle moderasyon ve yaptırımlar. Başlıklar ve gerekçe adları istenen dilde.
 */
export function transparencySheets(
  report: TransparencyReport,
  t: Translator,
  locale: Locale,
  timeZone: string,
): Sheet[] {
  const tr = (key: string) => t(`admin.transparency.${key}` as Key);
  const label = (key: string) => t(key as Key);
  const col = (key: string, type: Column['type'] = 'integer', width?: number): Column => ({
    header: tr(`columns.${key}`),
    type,
    ...(width ? { width } : {}),
  });
  const day = (value: string) => formatDate(new Date(`${value}T12:00:00Z`), locale, timeZone);
  const metric = (key: string, value: CellValue): CellValue[] => [tr(`metrics.${key}`), value];

  const { notices, userReports, ownInitiative, penalties, appeals } = report;
  const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
  const flags = Object.values(ownInitiative.automatedFlags);

  const summary: Sheet = {
    name: tr('sheets.summary'),
    columns: [col('metric', 'text', 48), col('value', 'integer', 16)],
    rows: [
      metric('from', day(report.from)),
      metric('to', day(report.to)),
      metric('activeRecipients', report.activeRecipients.averageMonthly),
      metric('noticesTotal', notices.total),
      metric('noticesMedianHours', notices.medianHours),
      metric('noticesWithPenalty', notices.withPenalty),
      ...REPORT_KINDS.map((kind) =>
        metric(`reports.${kind}`, sum(Object.values(userReports[kind]).map((o) => o.total))),
      ),
      metric('listingRejections', sum(Object.values(ownInitiative.listingRejections))),
      metric('automatedFlags', sum(flags.map((f) => f.total))),
      metric('reviewsHeld', ownInitiative.reviewsHeld),
      metric('reviewsHidden', ownInitiative.reviewsHidden),
      metric('questionsHidden', ownInitiative.questionsHidden),
      metric('buyRequestsHidden', ownInitiative.buyRequestsHidden),
      metric('penaltiesTotal', penalties.total),
      metric('penaltiesRevoked', penalties.revoked),
      metric('appealsTotal', appeals.total),
      metric('appealsUpheld', appeals.upheld),
      metric('appealsRevoked', appeals.revoked),
      metric('appealsPending', appeals.pending),
      metric('appealsMedianHours', appeals.medianHours),
    ],
  };

  const noticeSheet: Sheet = {
    name: tr('sheets.notices'),
    columns: [
      col('reason', 'text', 36),
      col('total'),
      col('removed'),
      col('noAction'),
      col('open'),
    ],
    rows: NOTICE_REASONS.map((reason) => {
      const row = notices.byReason[reason];
      return [label(`dsa.reasons.${reason}`), row.total, row.removed, row.noAction, row.open];
    }),
  };

  const reasonLabel: Record<(typeof REPORT_KINDS)[number], (reason: string) => string> = {
    listings: (r) => label(`listing.reports.reasons.${r}`),
    messages: (r) => label(`web.messages.reasons.${r}`),
    reviews: (r) => label(`review.reportReasons.${r}`),
    questions: (r) => label(`review.reportReasons.${r}`),
    buyRequests: (r) => label(`review.reportReasons.${r}`),
  };
  const reportSheet: Sheet = {
    name: tr('sheets.reports'),
    columns: [
      col('type', 'text', 14),
      col('reason', 'text', 36),
      col('total'),
      col('actioned'),
      col('dismissed'),
      col('open'),
    ],
    rows: REPORT_KINDS.flatMap((kind) =>
      REPORT_REASONS[kind].map((reason) => {
        const row = userReports[kind][reason]!;
        return [
          tr(`reportKinds.${kind}`),
          reasonLabel[kind](reason),
          row.total,
          row.actioned,
          row.dismissed,
          row.open,
        ];
      }),
    ),
  };

  const moderationSheet: Sheet = {
    name: tr('sheets.moderation'),
    columns: [
      col('category', 'text', 28),
      col('code', 'text', 36),
      col('total'),
      col('confirmed'),
      col('cleared'),
      col('open'),
    ],
    rows: [
      ...REJECT_CODES.map((code): CellValue[] => [
        tr('categories.rejection'),
        label(`listing.rejectReasons.${code}`),
        ownInitiative.listingRejections[code],
        null,
        null,
        null,
      ]),
      ...AUTOMATED_SOURCES.map((source): CellValue[] => {
        const row = ownInitiative.automatedFlags[source]!;
        return [
          tr('categories.flag'),
          label(`moderation.flagSources.${source}`),
          row.total,
          row.confirmed,
          row.cleared,
          row.open,
        ];
      }),
      [tr('categories.review'), tr('metrics.reviewsHeld'), ownInitiative.reviewsHeld],
      [tr('categories.review'), tr('metrics.reviewsHidden'), ownInitiative.reviewsHidden],
      [tr('categories.question'), tr('metrics.questionsHidden'), ownInitiative.questionsHidden],
      [
        tr('categories.buyRequest'),
        tr('metrics.buyRequestsHidden'),
        ownInitiative.buyRequestsHidden,
      ],
    ],
  };

  const penaltySheet: Sheet = {
    name: tr('sheets.penalties'),
    columns: [
      col('category', 'text', 14),
      col('code', 'text', 40),
      col('total'),
      col('moderator'),
      col('automated'),
    ],
    rows: [
      ...PENALTY_LEVELS.map((level): CellValue[] => {
        const row = penalties.byLevel[level];
        return [
          tr('categories.level'),
          label(`penalties.levels.${level}`),
          row.moderator + row.automated,
          row.moderator,
          row.automated,
        ];
      }),
      ...PENALTY_REASONS.map((reason): CellValue[] => [
        tr('categories.reason'),
        label(`penalties.reasons.${reason}`),
        penalties.byReason[reason],
      ]),
    ],
  };

  return [summary, noticeSheet, reportSheet, moderationSheet, penaltySheet];
}
