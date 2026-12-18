import { cache } from 'react';
import type { LegalDocumentView, LegalIndexItem } from '../lib/legal';
import { api } from './api';

/** Yasal metin dizini (oturumsuz). */
export const loadLegalIndex = cache(async () => {
  const result = await api<{ items: LegalIndexItem[] }>('/v1/legal', { auth: false });
  return result.ok ? result.data.items : null;
});

/** Metin; yoksa (tür veya sürüm) null. Market ve dil istekten. */
export const loadLegalDocument = cache(async (slug: string, version?: string) => {
  const query = version ? `?version=${encodeURIComponent(version)}` : '';
  const result = await api<LegalDocumentView>(`/v1/legal/${encodeURIComponent(slug)}${query}`, {
    auth: false,
  });
  return result.ok ? result.data : null;
});
