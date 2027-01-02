import type { FaqTopic, FaqValue } from '@argus/config';
import type { Locale } from '@argus/types';

export interface FaqText {
  readonly question: string;
  readonly answer: string;
}

/** `GET /v1/admin/:market/faq` (ADR-0153). */
export interface FaqAdminItem {
  readonly ref: string;
  readonly builtIn: boolean;
  readonly topic: FaqTopic;
  readonly hidden: boolean;
  readonly offered: boolean;
  /** Panelden yazılan metinler. */
  readonly texts: Partial<Record<Locale, FaqText>>;
  /** Hazır sorunun sitedeki metni; değerler `{ad}` olarak durur. */
  readonly site: Record<Locale, FaqText> | null;
}

export interface FaqAdminView {
  readonly locales: readonly Locale[];
  readonly defaultLocale: Locale;
  readonly values: Record<Locale, Record<FaqValue, string>>;
  readonly items: readonly FaqAdminItem[];
}

export interface FaqBody {
  readonly topic: string;
  readonly hidden: boolean;
  readonly texts: readonly (FaqText & { readonly locale: Locale })[];
}

/** Listede gösterilen soru: panelin dilinde, yoksa varsayılan dilde. */
export function faqQuestion(item: FaqAdminItem, locale: Locale, fallback: Locale): string {
  return (item.texts[locale] ?? item.site?.[locale] ?? item.texts[fallback])?.question ?? item.ref;
}

/** Düzenleme formu → API gövdesi; yalnızca `own.<dil>` işaretli dillerin metni gider. */
export function faqBody(form: FormData, locales: readonly Locale[]): FaqBody {
  const value = (name: string) => String(form.get(name) ?? '').trim();
  return {
    topic: value('topic'),
    hidden: form.get('hidden') === 'on',
    texts: locales
      .filter((locale) => form.get(`own.${locale}`) === 'on')
      .map((locale) => ({
        locale,
        question: value(`question.${locale}`),
        answer: value(`answer.${locale}`),
      })),
  };
}

/** API alan yolu (`texts.1.answer`) → formdaki alan adı (`answer.en`). */
export function faqFieldName(field: string, body: FaqBody): string {
  const match = /^texts\.(\d+)\.(\w+)$/.exec(field);
  const text = match ? body.texts[Number(match[1])] : undefined;
  return match && text ? `${match[2]}.${text.locale}` : field;
}

/** Soruyu bir yukarı (-1) ya da aşağı (1) taşıyan yeni sıra; kenardaysa null. */
export function movedRefs(refs: readonly string[], index: number, by: -1 | 1): string[] | null {
  const other = refs[index + by];
  const ref = refs[index];
  if (ref === undefined || other === undefined) return null;
  const next = [...refs];
  next[index] = other;
  next[index + by] = ref;
  return next;
}
