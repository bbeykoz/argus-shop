import type { LegalDocumentType, Locale } from '@argus/types';

/** `GET /v1/admin/:market/legal` (Faz 9a, ADR-0066). */
export interface LegalAdminView {
  readonly locales: readonly Locale[];
  readonly defaultLocale: Locale;
  readonly types: readonly {
    readonly type: LegalDocumentType;
    readonly slug: string;
    readonly reconsentAllowed: boolean;
    readonly current: LegalCurrent | null;
    readonly titles: Partial<Record<Locale, string>>;
  }[];
}

export interface LegalCurrent {
  readonly version: string;
  readonly publishedAt: string;
  readonly requiresReconsent: boolean;
}

export interface LegalText {
  readonly locale: Locale;
  readonly title: string;
  readonly body: string;
  readonly changeSummary: string | null;
}

export interface LegalVersionItem {
  readonly version: string;
  readonly publishedAt: string;
  readonly changeSummary: string | null;
  readonly requiresReconsent: boolean;
  readonly locales: readonly Locale[];
  readonly seeded: boolean;
}

/** `GET /v1/admin/:market/legal/:slug`. */
export interface LegalAdminDocument {
  readonly type: LegalDocumentType;
  readonly slug: string;
  readonly locales: readonly Locale[];
  readonly defaultLocale: Locale;
  readonly reconsentAllowed: boolean;
  readonly current: LegalCurrent | null;
  readonly texts: readonly LegalText[];
  readonly versions: readonly LegalVersionItem[];
}

export interface LegalPublishBody {
  readonly type: LegalDocumentType;
  readonly requiresReconsent: boolean;
  readonly texts: readonly {
    readonly locale: Locale;
    readonly title: string;
    readonly body: string;
    readonly changeSummary?: string;
  }[];
}

/**
 * Yayım formu → API gövdesi. Varsayılan dil her zaman, diğer diller `include.<dil>` işaretliyse.
 * Alanlar `title.<dil>`, `body.<dil>`, `changeSummary.<dil>` adlarıyla gelir.
 */
export function legalPublishBody(
  form: FormData,
  type: LegalDocumentType,
  locales: readonly Locale[],
  defaultLocale: Locale,
  reconsentAllowed: boolean,
): LegalPublishBody {
  const value = (name: string) => String(form.get(name) ?? '').trim();
  const texts = locales
    .filter((locale) => locale === defaultLocale || form.get(`include.${locale}`) === 'on')
    .map((locale) => {
      const summary = value(`changeSummary.${locale}`);
      return {
        locale,
        title: value(`title.${locale}`),
        body: value(`body.${locale}`),
        ...(summary ? { changeSummary: summary } : {}),
      };
    });
  return {
    type,
    requiresReconsent: reconsentAllowed && form.get('requiresReconsent') === 'on',
    texts,
  };
}

/** API alan yolu (`texts.1.body`) → formdaki alan adı (`body.en`). */
export function legalFieldName(field: string, body: LegalPublishBody): string {
  const match = /^texts\.(\d+)\.(\w+)$/.exec(field);
  const text = match ? body.texts[Number(match[1])] : undefined;
  return match && text ? `${match[2]}.${text.locale}` : field;
}
