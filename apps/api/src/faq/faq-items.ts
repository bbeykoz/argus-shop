import {
  FAQ_GROUPS,
  FAQ_TOPICS,
  fillFaq,
  type FaqKey,
  type FaqTopic,
  type FaqValue,
  type MarketConfig,
} from '@argus/config';
import { createTranslator, FORMAT_LOCALES, formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';

export type FaqText = { readonly question: string; readonly answer: string };
export type FaqTexts = Partial<Record<Locale, FaqText>>;

/** `FaqItem` satırı: hazır sorunun (`key`) değişikliği ya da panelden eklenen soru. */
export interface FaqRow {
  readonly id: string;
  readonly key: string | null;
  readonly topic: string;
  readonly position: number;
  readonly hidden: boolean;
  readonly texts: unknown;
}

export interface FaqEntry {
  /** Hazır soruda anahtar, eklenen soruda kayıt kimliği. */
  readonly ref: string;
  readonly key: FaqKey | null;
  readonly topic: FaqTopic;
  readonly position: number;
  readonly hidden: boolean;
  /** Panelden yazılan metinler; hazır soruda yazılmayan dil sitenin metnini gösterir. */
  readonly texts: FaqTexts;
}

const isTopic = (topic: string): topic is FaqTopic =>
  (FAQ_TOPICS as readonly string[]).includes(topic);

/** Hazır sorular (kayıtlı değişiklikleriyle) ve eklenenler; başlık ve sıra düzeninde. */
export function faqEntries(rows: readonly FaqRow[]): FaqEntry[] {
  const saved = new Map(rows.filter((row) => row.key !== null).map((row) => [row.key, row]));
  const builtIn = FAQ_GROUPS.flatMap((group) =>
    group.items.map((key, index): FaqEntry => {
      const row = saved.get(key);
      return {
        ref: key,
        key,
        topic: row && isTopic(row.topic) ? row.topic : group.id,
        position: row?.position ?? index,
        hidden: row?.hidden ?? false,
        texts: (row?.texts ?? {}) as FaqTexts,
      };
    }),
  );
  const added = rows.flatMap((row): FaqEntry[] =>
    row.key === null && isTopic(row.topic)
      ? [
          {
            ref: row.id,
            key: null,
            topic: row.topic,
            position: row.position,
            hidden: row.hidden,
            texts: row.texts as FaqTexts,
          },
        ]
      : [],
  );
  const order = (entry: FaqEntry) => FAQ_TOPICS.indexOf(entry.topic);
  return [...builtIn, ...added].sort((a, b) => order(a) - order(b) || a.position - b.position);
}

/** Başlığın sonundaki boş sıra. */
export function endOf(entries: readonly FaqEntry[], topic: FaqTopic): number {
  return Math.max(-1, ...entries.filter((e) => e.topic === topic).map((e) => e.position)) + 1;
}

/** Kapıda ödeme sorusu yalnızca açık olduğu markette gösterilir. */
export const isOffered = (key: FaqKey | null, config: MarketConfig) =>
  key !== 'cod' || config.cashOnDelivery.enabled;

/** Metne yerleşen değerler, marketin güncel ayarından. */
export function faqValues(config: MarketConfig, locale: Locale): Record<FaqValue, string> {
  const { payments } = config;
  return {
    approveHours: String(payments.timers.approveHours.physical),
    shipDays: String(payments.timers.shipBusinessDays),
    commission: new Intl.NumberFormat(FORMAT_LOCALES[locale], {
      style: 'percent',
      maximumFractionDigits: 1,
    }).format(payments.fees.sellerCommissionBps / 10_000),
    minPayout: formatMoney(
      { amountMinor: payments.payouts.minMinor, currency: config.currency },
      locale,
      { trimZeros: true },
    ),
    deleteDays: String(config.accountDeletionGraceDays),
  };
}

/** Hazır sorunun sitedeki metni. */
export function siteText(key: FaqKey, locale: Locale, config: MarketConfig): FaqText {
  const t = createTranslator(locale);
  return {
    question: t(`info.faq.items.${key}.q`),
    answer: t(`info.faq.items.${key}.a`, {
      ...faqValues(config, locale),
      deleteDays: config.accountDeletionGraceDays,
    }),
  };
}

/** Çoğul biçimli metinde gün sayısının yerini bulmak için; ayarlarda kullanılmayan bir değer. */
const DRAFT_DAYS = 777;

/** Hazır metnin düzenlenecek hâli: değerler `{ad}` olarak kalır, ayar değişince metin de değişir. */
export function draftText(key: FaqKey, locale: Locale): FaqText {
  const t = createTranslator(locale);
  return {
    question: t(`info.faq.items.${key}.q`),
    answer: t(`info.faq.items.${key}.a`, {
      approveHours: '{approveHours}',
      shipDays: '{shipDays}',
      commission: '{commission}',
      minPayout: '{minPayout}',
      deleteDays: DRAFT_DAYS,
    }).replace(String(DRAFT_DAYS), '{deleteDays}'),
  };
}

/** Ziyaretçinin gördüğü metin: panelde yazılan, yoksa sitenin metni, yoksa varsayılan dildeki. */
export function shownText(entry: FaqEntry, locale: Locale, config: MarketConfig): FaqText | null {
  const own = entry.texts[locale];
  if (!own && entry.key) return siteText(entry.key, locale, config);
  const text = own ?? entry.texts[config.defaultLocale];
  if (!text) return null;
  const values = faqValues(config, locale);
  return { question: fillFaq(text.question, values), answer: fillFaq(text.answer, values) };
}
