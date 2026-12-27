import type { AdSlot } from '@argus/config';
import { cookies } from 'next/headers';
import { serverEnv } from '../env';
import {
  consentCookieName,
  emptyPlaces,
  pageSlots,
  parseConsent,
  slotSource,
  type AdItem,
  type AdItems,
  type AdNetwork,
  type AdPage,
  type AdPlace,
  type Consent,
} from '../lib/ads';
import { api } from './api';
import { pageContext } from './context';

/** Sayfanın reklamları: doğrudan yerler API'den, ağ yerleri yalnızca yapılandırmadan. */
export interface PageAds {
  readonly direct: AdItems;
  /** Reklam ağının gösterilebileceği yerler (ağ açık ve reklam çerezine onay var). */
  readonly network: readonly AdSlot[];
  readonly adNetwork: AdNetwork;
  readonly popup: {
    readonly slot: AdSlot;
    readonly item: AdItem;
    readonly hours: number;
    readonly mobileDelaySeconds: number;
  } | null;
  /** İşaretlenecek boş yerler; `AD_PLACEHOLDERS` kapalıyken boş. */
  readonly places: readonly AdPlace[];
}

export async function readConsent(): Promise<Consent | null> {
  const name = consentCookieName(serverEnv().cookieSecure);
  return parseConsent((await cookies()).get(name)?.value);
}

/**
 * Sayfa türü için reklamlar. API yanıt vermezse reklamsız devam edilir (sayfa bozulmaz).
 * Pop-up yalnızca çerez tercihi verilmişse: onay bandının üstüne açılmaz.
 */
export async function loadPageAds(
  page: AdPage,
  options: { readonly digital?: boolean; readonly categoryId?: string | null } = {},
): Promise<PageAds> {
  const { config } = await pageContext();
  const { adNetwork, adPlaceholders } = serverEnv();
  const consent = await readConsent();
  const pageOf = pageSlots(page, options.digital ?? false);
  const { banners, popup } = pageOf;
  const slots = [...banners, ...(popup ? [popup] : [])];
  const direct = slots.filter((slot) => slotSource(config, slot) === 'DIRECT');
  const network =
    adNetwork.kind !== 'off' && consent?.ads
      ? slots.filter((slot) => slotSource(config, slot) === 'NETWORK')
      : [];

  let items: AdItems = {};
  if (direct.length > 0) {
    const query = new URLSearchParams({ slots: direct.join(',') });
    if (options.categoryId) query.set('category', options.categoryId);
    const result = await api<{ items: AdItems }>(`/v1/ads?${query.toString()}`, { auth: false });
    if (result.ok) items = result.data.items;
  }
  const popupItem = popup && consent ? items[popup]?.[0] : undefined;
  return {
    direct: items,
    network,
    adNetwork,
    popup:
      popup && popupItem
        ? {
            slot: popup,
            item: popupItem,
            hours: config.ads.popupHours,
            mobileDelaySeconds: config.ads.popupMobileDelaySeconds,
          }
        : null,
    places: adPlaceholders
      ? emptyPlaces(config, pageOf, { direct: items, network, adNetwork })
      : [],
  };
}
