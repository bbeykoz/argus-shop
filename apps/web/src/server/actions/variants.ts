'use server';

import type { FormState } from '@argus/bff';
import { getTranslations } from 'next-intl/server';
import { isUuid } from '../../lib/listing-api';
import type { VariantInput } from '../../lib/variants';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';

/** Ürünün beden ve renk stoklarını, fiyat farklarını ve renk fotoğraflarını yazar (ADR-0138, 0152). Değerleri ve sınırları API denetler. */
export async function saveVariantsAction(
  listingId: string,
  input: {
    readonly items: readonly VariantInput[];
    /** Formda görülen adetler: bu arada satış olduysa yazılmaz. */
    readonly expected: Readonly<Record<string, number>>;
    /** Fotoğrafın gösterdiği renk; yazılmayan fotoğraf bütün renklerindir. */
    readonly photos: Readonly<Record<string, string>>;
  },
): Promise<FormState> {
  if (!isUuid(listingId)) {
    const t = await getTranslations('common');
    return { status: 'error', message: t('errors.notFound') };
  }
  const result = await api(`/v1/me/listings/${listingId}/variants`, { method: 'PUT', body: input });
  // Değişen stokta da çizilir: satıcı güncel sayıyı görür.
  refreshPages();
  if (!result.ok) return failure(result.error);
  const t = await getTranslations('web.variants.editor');
  return success(t(input.items.length > 0 ? 'saved' : 'removed'));
}
