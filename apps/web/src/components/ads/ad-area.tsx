import { AD_FORMATS, AD_SLOT_FORMATS, type AdSlot } from '@argus/config';
import type { ReactNode } from 'react';
import type { PageAds } from '../../server/ads';
import { AdBanner } from './ad-banner';
import { AdPlaceMap, AdPlaceholder } from './ad-place';
import { AdPopup } from './ad-popup';
import { NetworkSlot } from './network-slot';

/**
 * Bir reklam yeri. Yer ya reklam ağınındır ya doğrudan satışın (ADR-0059): ağ yeri yalnızca ağ
 * bileşenini, doğrudan yer yalnızca API'den gelen reklamları gösterir. Boş yer çizilmez; deneme
 * sitesinde yerin işareti durur (ADR-0110).
 */
export function AdArea({
  ads,
  slot,
  className,
}: {
  readonly ads: PageAds;
  readonly slot: AdSlot;
  readonly className?: string;
}) {
  const place = ads.places.find((p) => p.slot === slot);
  if (place) return <AdPlaceholder place={place} className={className} />;
  if (ads.network.includes(slot)) {
    const { width, height } = AD_FORMATS[AD_SLOT_FORMATS[slot].desktop];
    return (
      <NetworkSlot
        slot={slot}
        network={ads.adNetwork}
        width={width}
        height={height}
        className={className}
      />
    );
  }
  const items = ads.direct[slot] ?? [];
  if (items.length === 0) return null;
  if (items.length === 1) return <AdBanner item={items[0]!} slot={slot} className={className} />;
  return (
    <div
      className={`grid justify-items-center gap-4 sm:grid-cols-2 lg:grid-cols-3 ${className ?? ''}`}
      data-testid={`ad-group-${slot}`}
    >
      {items.map((item) => (
        <AdBanner key={item.token} item={item} slot={slot} />
      ))}
    </div>
  );
}

/** Dijital bölümün sol ve sağ dikey bannerları: yalnızca geniş ekranda (≥1536 px). */
export function AdRails({
  ads,
  children,
}: {
  readonly ads: PageAds;
  readonly children: ReactNode;
}) {
  return (
    <div className="2xl:mx-auto 2xl:grid 2xl:max-w-[96rem] 2xl:grid-cols-[160px_minmax(0,1fr)_160px] 2xl:gap-6 2xl:px-4">
      <div className="hidden 2xl:block">
        <div className="sticky top-4 pt-8">
          <AdArea ads={ads} slot="DIGITAL_LEFT" />
        </div>
      </div>
      <div className="min-w-0">{children}</div>
      <div className="hidden 2xl:block">
        <div className="sticky top-4 pt-8">
          <AdArea ads={ads} slot="DIGITAL_RIGHT" />
        </div>
      </div>
    </div>
  );
}

/** Yerde gösterilecek bir şey var mı (reklam ya da deneme sitesinde yerin işareti)? */
export const hasAd = (ads: PageAds, slot: AdSlot): boolean =>
  (ads.direct[slot] ?? []).length > 0 || ads.places.some((p) => p.slot === slot);

/** Açılış pop-up'ı ve deneme sitesinde sayfanın reklam haritası. */
export function AdPopupArea({ ads }: { readonly ads: PageAds }) {
  const { popup, places } = ads;
  return (
    <>
      {popup ? (
        <AdPopup
          slot={popup.slot}
          item={popup.item}
          hours={popup.hours}
          mobileDelaySeconds={popup.mobileDelaySeconds}
        />
      ) : null}
      {places.length > 0 ? <AdPlaceMap places={places} /> : null}
    </>
  );
}
