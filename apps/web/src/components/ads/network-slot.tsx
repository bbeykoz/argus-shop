'use client';

import { useTranslations } from 'next-intl';
import Script from 'next/script';
import { useEffect, useRef } from 'react';
import type { AdNetwork, AdSlot } from '../../lib/ads';

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/**
 * Reklam ağına ayrılmış yer (ADR-0059). Yalnızca ağın betiği yüklenir; doğrudan kampanya bu
 * yere hiç gelmez. Sunucu yalnızca reklam çerezine onay varsa çizer. Geliştirmede (`stub`)
 * boyutunda gri kutu.
 */
export function NetworkSlot({
  slot,
  network,
  width,
  height,
  className,
}: {
  readonly slot: AdSlot;
  readonly network: AdNetwork;
  readonly width: number;
  readonly height: number;
  readonly className?: string;
}) {
  const t = useTranslations('web.ads');
  const pushed = useRef(false);
  const unit = network.kind === 'adsense' ? network.units[slot] : undefined;
  useEffect(() => {
    if (!unit || pushed.current) return;
    pushed.current = true;
    (window.adsbygoogle = window.adsbygoogle ?? []).push({});
  }, [unit]);
  if (network.kind === 'off' || (network.kind === 'adsense' && !unit)) return null;
  return (
    <div
      className={`flex flex-col items-center gap-1 ${className ?? ''}`}
      data-testid={`ad-network-${slot}`}
    >
      <span className="self-start text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {t('label')}
      </span>
      {network.kind === 'stub' ? (
        <div
          className="flex max-w-full items-center justify-center rounded-md border border-dashed border-border bg-muted p-2 text-center text-xs text-muted-foreground"
          style={{ width, height }}
        >
          {t('networkStub', { width, height })}
        </div>
      ) : (
        <>
          <Script
            id="adsbygoogle"
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${network.client}`}
            strategy="afterInteractive"
            crossOrigin="anonymous"
          />
          <ins
            className="adsbygoogle"
            style={{ display: 'inline-block', width, height }}
            data-ad-client={network.client}
            data-ad-slot={unit}
          />
        </>
      )}
    </div>
  );
}
