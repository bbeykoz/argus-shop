import { describe, expect, it } from 'vitest';
import {
  isLegalDocumentType,
  LEGAL_DOCUMENT_TYPES,
  LEGAL_SLUGS,
  legalTypeFromSlug,
} from './legal.js';

describe('legal document types', () => {
  it('maps every type to a unique slug and back', () => {
    const slugs = LEGAL_DOCUMENT_TYPES.map((type) => LEGAL_SLUGS[type]);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const type of LEGAL_DOCUMENT_TYPES)
      expect(legalTypeFromSlug(LEGAL_SLUGS[type])).toBe(type);
  });

  it('rejects unknown values', () => {
    expect(legalTypeFromSlug('unknown')).toBeNull();
    expect(isLegalDocumentType('TERMS')).toBe(true);
    expect(isLegalDocumentType('terms')).toBe(false);
  });
});
