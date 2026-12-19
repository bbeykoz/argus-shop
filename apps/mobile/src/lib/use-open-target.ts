import type { NotificationTarget } from '@argus/types';
import { router } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useCallback } from 'react';
import { env } from './env';
import { appRouteFor, siteUrlFor } from './notification-target';
import { usePreferences } from './preferences';

/**
 * Bildirim hedefini açar: uygulamada ekranı varsa (ilan, sohbet, mesajlar, bildirimler) ekran,
 * yoksa (sipariş, destek…) sitedeki sayfa uygulama içi tarayıcıda (ADR-0074).
 */
export function useOpenTarget(): (target: NotificationTarget) => void {
  const { market, suggestedMarket, locale } = usePreferences();
  const current = market ?? suggestedMarket;
  return useCallback(
    (target: NotificationTarget) => {
      const route = appRouteFor(target);
      if (route) {
        router.push(route as never);
        return;
      }
      const url = siteUrlFor(env, current, locale, target);
      if (url) void openBrowserAsync(url);
    },
    [current, locale],
  );
}
