/**
 * Mobil sohbet yardımcıları. Ortak kurallar (birleştirme, son teklif, okundu, hazır cevaplar,
 * şikâyet sebepleri) `@argus/types` içinde (ADR-0085).
 */
export {
  counterpartName,
  lastReadMine,
  MESSAGE_MAX,
  MESSAGE_REPORT_REASONS as REPORT_REASONS,
  mergeMessages,
  QUICK_REPLIES,
  TYPING_EMIT_MS,
  TYPING_SHOWN_MS,
  withLatestOffers,
  type MessageReportReason as ReportReason,
} from '@argus/types';

/** Cihazın saat dilimi (tarih ve saat gösterimi). */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
