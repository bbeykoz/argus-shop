'use client';

import { applyMarketOverrides, type MarketOverrides } from '@argus/config';
import type { Market } from '@argus/types';
import { useMemo } from 'react';

/**
 * Sunucunun uyguladığı market ayarı farklarını tarayıcıdaki kayda da uygular (ADR-0064):
 * istemci bileşenleri (ör. ilan sihirbazının kazanç önizlemesi) sunucuyla aynı değeri okur.
 * Çocuklardan önce, render sırasında uygulanır; aynı farklar tekrar doğrulanmaz.
 */
export function MarketSettings({
  overrides,
}: {
  readonly overrides: Readonly<Record<Market, MarketOverrides>>;
}) {
  const key = JSON.stringify(overrides);
  useMemo(() => {
    for (const [market, value] of Object.entries(JSON.parse(key) as typeof overrides)) {
      applyMarketOverrides(market as Market, value);
    }
  }, [key]);
  return null;
}
