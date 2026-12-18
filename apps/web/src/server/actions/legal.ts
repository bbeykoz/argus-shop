'use server';

import type { LegalDocumentType } from '@argus/types';
import { api } from '../api';
import { refreshPages } from '../form';

/** Güncellenen yasal metnin kabulü (Faz 9a, ADR-0066); bant sayfa yenilenince kalkar. */
export async function acceptLegalAction(types: readonly LegalDocumentType[]): Promise<void> {
  await api('/v1/me/legal/accept', { method: 'POST', body: { types } });
  refreshPages();
}
