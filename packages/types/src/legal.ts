/**
 * Yasal metin türleri (Faz 9a, ADR-0066). Sözleşme, aydınlatma ve pazarlama izni rıza kaydına
 * bağlanır; diğerleri bilgilendirme sayfasıdır. Adres parçası (`slug`) dilden bağımsızdır.
 */
export const LEGAL_DOCUMENT_TYPES = [
  'TERMS',
  'PRIVACY_NOTICE',
  'MARKETING_CONSENT',
  'COOKIE_POLICY',
  'DISTANCE_SALES',
  'PROHIBITED_ITEMS',
] as const;
export type LegalDocumentType = (typeof LEGAL_DOCUMENT_TYPES)[number];

export const LEGAL_SLUGS: Readonly<Record<LegalDocumentType, string>> = {
  TERMS: 'terms',
  PRIVACY_NOTICE: 'privacy',
  MARKETING_CONSENT: 'marketing-consent',
  COOKIE_POLICY: 'cookies',
  DISTANCE_SALES: 'distance-sales',
  PROHIBITED_ITEMS: 'prohibited-items',
};

/** Yeni sürümü yeniden onay isteyebilen türler (kabul edilmesi gereken metinler). */
export const RECONSENT_TYPES: readonly LegalDocumentType[] = ['TERMS'];

export function isLegalDocumentType(value: unknown): value is LegalDocumentType {
  return typeof value === 'string' && (LEGAL_DOCUMENT_TYPES as readonly string[]).includes(value);
}

export function legalTypeFromSlug(slug: string): LegalDocumentType | null {
  const entry = Object.entries(LEGAL_SLUGS).find(([, value]) => value === slug);
  return entry ? (entry[0] as LegalDocumentType) : null;
}
