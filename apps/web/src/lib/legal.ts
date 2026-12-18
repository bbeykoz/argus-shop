import type { LegalDocumentType, Locale } from '@argus/types';

/** API `GET /v1/legal` öğesi (Faz 9a, ADR-0066). */
export interface LegalIndexItem {
  readonly type: LegalDocumentType;
  readonly slug: string;
  readonly title: string;
  readonly version: string;
  readonly publishedAt: string;
  readonly locale: Locale;
  readonly fallback: boolean;
}

export interface LegalVersion {
  readonly version: string;
  readonly publishedAt: string;
  readonly changeSummary: string | null;
  readonly requiresReconsent: boolean;
  readonly locales: readonly Locale[];
}

/** API `GET /v1/legal/:slug` yanıtı. */
export interface LegalDocumentView {
  readonly type: LegalDocumentType;
  readonly slug: string;
  readonly version: string;
  readonly current: boolean;
  readonly title: string;
  readonly body: string;
  readonly changeSummary: string | null;
  readonly requiresReconsent: boolean;
  readonly publishedAt: string;
  readonly locale: Locale;
  readonly fallback: boolean;
  readonly versions: readonly LegalVersion[];
}

const VERSION = /^\d{4}-\d{2}-\d{2}(-\d{1,3})?$/;

/** `?version=` değeri: geçerli sürüm adı ya da undefined (güncel sürüm). */
export function versionParam(value: unknown): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' && VERSION.test(raw) ? raw : undefined;
}

/** Arama motoru açıklaması: metnin ilk paragrafı, Markdown işaretleri temizlenmiş. */
export function legalDescription(body: string, max = 160): string {
  const paragraph =
    body
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .find((block) => block && !/^(#|>|[-*]\s|\d+[.)]\s)/.test(block)) ?? '';
  const plain = paragraph
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}
