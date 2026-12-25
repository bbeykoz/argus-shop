'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';

const WORKER_URL = new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href;

/** MapLibre yalnızca harita açılınca yüklenir; işçi dosyasının yolu paketleyicide ayrıca verilir. */
export async function loadMapLibre() {
  const maplibregl = await import('maplibre-gl');
  maplibregl.setWorkerUrl(WORKER_URL);
  return maplibregl;
}

/** Haritanın kendi düğme ve ipucu metinleri, sayfanın dilinde. */
export function useMapTexts(): Record<string, string> {
  const t = useTranslations('web.search.mapView');
  return useMemo(
    () => ({
      'NavigationControl.ZoomIn': t('zoomIn'),
      'NavigationControl.ZoomOut': t('zoomOut'),
      'CooperativeGesturesHandler.WindowsHelpText': t('windowsHelp'),
      'CooperativeGesturesHandler.MacHelpText': t('macHelp'),
      'CooperativeGesturesHandler.MobileHelpText': t('mobileHelp'),
    }),
    [t],
  );
}
