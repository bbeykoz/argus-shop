'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import type { AdItem, AdSlot } from '../../lib/ads';
import { useImpression } from './impressions';

/** Reklamın tıklama adresi: web jetonu API'ye iletir ve hedefe yönlendirir. */
export const adClickHref = (token: string) => `/api/ad/${encodeURIComponent(token)}`;

/**
 * Şeffaflık kutusu (DSA md. 26): reklam olduğu, kim adına gösterildiği, kimin ödediği ve neden
 * gösterildiği. Hedefleme yalnızca bağlamsaldır; profil kullanılmaz.
 */
export function WhyThisAd({ item }: { readonly item: AdItem }) {
  const t = useTranslations('web.ads');
  return (
    <details className="text-xs text-muted-foreground" data-testid="ad-why">
      <summary className="cursor-pointer select-none hover:underline">{t('why')}</summary>
      <div className="mt-1 flex flex-col gap-0.5 rounded-md border border-border bg-card p-2 text-left">
        <p>{t('advertiser', { name: item.advertiser })}</p>
        {item.payer ? <p>{t('payer', { name: item.payer })}</p> : null}
        <ul className="list-disc pl-4">
          {item.reasons.map((reason) => (
            <li key={reason}>{t(`reasons.${reason}`)}</li>
          ))}
        </ul>
        <p>{t('noProfiling')}</p>
      </div>
    </details>
  );
}

/** Görsel: mobil biçim varsa dar ekranda o gösterilir. */
export function AdPicture({ item, eager }: { readonly item: AdItem; readonly eager?: boolean }) {
  const { desktop, mobile } = item;
  return (
    <picture>
      {mobile ? <source media="(max-width: 767px)" srcSet={mobile.url} /> : null}
      {/* Görsel CDN'den, biçimin boyutunda; next/image dönüşümü gerekmez. */}
      <img
        src={desktop.url}
        alt={desktop.alt}
        width={desktop.width}
        height={desktop.height}
        loading={eager ? 'eager' : 'lazy'}
        className="block h-auto max-w-full"
      />
    </picture>
  );
}

/** Doğrudan satılan tek reklam: etiket, görsel bağlantısı ve şeffaflık kutusu. */
export function AdBanner({
  item,
  slot,
  className,
}: {
  readonly item: AdItem;
  readonly slot: AdSlot;
  readonly className?: string;
}) {
  const t = useTranslations('web.ads');
  const ref = useRef<HTMLDivElement>(null);
  useImpression(ref, item.token);
  return (
    <div
      ref={ref}
      className={`flex flex-col items-center gap-1 ${className ?? ''}`}
      data-testid={`ad-${slot}`}
      data-ad-slot={slot}
    >
      <span className="self-start text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {t('label')}
      </span>
      <a
        href={adClickHref(item.token)}
        target="_blank"
        rel="sponsored noopener noreferrer"
        className="block rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <AdPicture item={item} />
      </a>
      <div className="self-start">
        <WhyThisAd item={item} />
      </div>
    </div>
  );
}
