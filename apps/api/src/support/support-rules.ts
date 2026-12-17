import type { SupportConfig } from '@argus/config';
import type { Market } from '@argus/types';

/** Destek eki olarak kabul edilen dosya türleri (Faz 8j, ADR-0062). */
export const SUPPORT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const SUPPORT_PDF_TYPE = 'application/pdf';
export const SUPPORT_FILE_TYPES = [...SUPPORT_IMAGE_TYPES, SUPPORT_PDF_TYPE] as const;
export type SupportFileType = (typeof SUPPORT_FILE_TYPES)[number];
export type SupportFileKind = 'IMAGE' | 'PDF';

/** Talepte en çok ileti: sınırsız büyüyen yazışma yerine yeni talep açılır. */
export const SUPPORT_MESSAGES_MAX = 200;
/** Kullanıcı ve görevli listelerinde bir sayfa. */
export const SUPPORT_PAGE = 20;
/** Ek indirme bağlantısının ömrü (saniye). */
export const SUPPORT_FILE_URL_TTL = 600;
/** PDF imzası (`%PDF-`): içerikten tür doğrulaması için okunan baş kısım. */
export const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d] as const;

export function supportFileKind(contentType: string): SupportFileKind | null {
  if ((SUPPORT_IMAGE_TYPES as readonly string[]).includes(contentType)) return 'IMAGE';
  return contentType === SUPPORT_PDF_TYPE ? 'PDF' : null;
}

export function maxBytesFor(kind: SupportFileKind, config: SupportConfig['attachments']): number {
  return kind === 'IMAGE' ? config.imageMaxBytes : config.pdfMaxBytes;
}

/** Dosya gerçekten PDF mi (baş baytlardan). */
export const isPdf = (head: Uint8Array) => PDF_MAGIC.every((byte, i) => head[i] === byte);

/** Tarayıcının yüklediği geçici dosya: kullanıcı başına (depo yaşam döngüsü temizler). */
export const supportUploadPrefix = (market: Market, userId: string) =>
  `uploads/support/${market.toLowerCase()}/${userId}/`;

/** İşlenmiş ekin kalıcı, gizli yeri (ekleri yalnızca talep sahibi yükler). */
export const supportFilePrefix = (market: Market, userId: string) =>
  `support/${market.toLowerCase()}/${userId}/`;

/** Görevlinin yanıt vermesi gereken an: kullanıcının ilk yanıtsız iletisinden itibaren. */
export function respondBy(current: Date | null, config: SupportConfig, now: Date): Date {
  return current ?? new Date(now.getTime() + config.firstResponseHours * 3_600_000);
}

/** Görevli yanıtı bu andan önceyse ve kullanıcı yazmadıysa talep otomatik kapanır. */
export const autoCloseBefore = (config: SupportConfig, now: Date) =>
  new Date(now.getTime() - config.autoCloseDays * 86_400_000);

/** Gösterilen talep numarası: `D-000123` (market içinde artan). */
export const ticketReference = (number: number) => `D-${String(number).padStart(6, '0')}`;

const WEEKDAYS: Readonly<Record<string, number>> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

/**
 * Canlı destek çalışma saatinde mi: market saat diliminde ISO hafta günü ve `HH:MM`
 * (başlangıç dahil, bitiş hariç).
 */
export function withinHours(
  now: Date,
  timeZone: string,
  hours: SupportConfig['liveChat'],
): boolean {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const day = WEEKDAYS[part('weekday')];
  if (!day || !hours.days.includes(day)) return false;
  const clock = `${part('hour')}:${part('minute')}`;
  return clock >= hours.from && clock < hours.to;
}
