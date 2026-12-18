import type { LegalDocumentType, Locale, Market } from '@argus/types';
import { openBrowserAsync } from 'expo-web-browser';
import { env, legalUrl } from './env';

/** Yasal metni sitede, uygulama içi tarayıcıda açar (metnin tek kaynağı site ve veritabanı). */
export async function openLegal(
  market: Market,
  locale: Locale,
  type: LegalDocumentType,
): Promise<void> {
  await openBrowserAsync(legalUrl(env, market, locale, type));
}
