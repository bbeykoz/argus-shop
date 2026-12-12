import { AD_FORMATS, AD_SLOT_FORMATS, type AdSlot } from '@argus/config';
import type { ReactNode } from 'react';
import type { PageAds } from '../../server/ads';
import { AdBanner } from './ad-banner';
import { AdPopup } from './ad-popup';
import { NetworkSlot } from './network-slot';

/**
 * Bir reklam yeri. Yer ya reklam ağınındır ya doğrudan satışın (ADR-0059): ağ yeri yalnızca ağ
 * bileşenini, doğrudan yer yalnızca API'den gelen reklamları gösterir. Boş yer hiç çizilmez.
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

export function AdPopupArea({ ads }: { readonly ads: PageAds }) {
  if (!ads.popup) return null;
  const { slot, item, hours, mobileDelaySeconds } = ads.popup;
  return <AdPopup slot={slot} item={item} hours={hours} mobileDelaySeconds={mobileDelaySeconds} />;
}
