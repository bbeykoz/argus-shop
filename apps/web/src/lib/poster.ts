import { keyFacts } from './key-facts';
import type { DisplayAttribute } from './listing-api';

const MAX_FACTS = 4;

/** Afişteki kısa bilgiler: galerinin altındakiler, uzaktan okunsun diye en çok dört tane. */
export const posterFacts = (root: string, attributes: readonly DisplayAttribute[]) =>
  keyFacts(root, attributes).slice(0, MAX_FACTS);

/** Büyük yazının boyu (afiş genişliğinin yüzdesi): uzun yazı da tek satıra sığar. */
export const headlineSize = (text: string): number =>
  Math.min(17, Math.floor(1180 / text.length) / 10);

/** Kupondaki alan adının boyu (afiş genişliğinin yüzdesi): uzun alan adı da tek satıra sığar. */
export const stripHostSize = (host: string): number =>
  Math.min(1.35, Math.floor(2300 / host.length) / 100);
