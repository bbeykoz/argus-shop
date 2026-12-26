'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

const WORKER_URL = new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href;

/** MapLibre yalnızca harita açılınca yüklenir; işçi dosyasının yolu paketleyicide ayrıca verilir. */
export async function loadMapLibre() {
  const maplibregl = await import('maplibre-gl');
  maplibregl.setWorkerUrl(WORKER_URL);
  return maplibregl;
}

/**
 * Haritanın kendi düğme ve ipucu metinleri, sayfanın dilinde. İlk değerler kalır: yerleşim yeniden
 * çizilince `t` değişir, metne bağlı kurulum haritayı söküp yeniden kurardı. Dil değişince sayfanın
 * tamamı değişir.
 */
export function useMapTexts(): Record<string, string> {
  const t = useTranslations('web.search.mapView');
  const [texts] = useState(() => ({
    'NavigationControl.ZoomIn': t('zoomIn'),
    'NavigationControl.ZoomOut': t('zoomOut'),
    'CooperativeGesturesHandler.WindowsHelpText': t('windowsHelp'),
    'CooperativeGesturesHandler.MacHelpText': t('macHelp'),
    'CooperativeGesturesHandler.MobileHelpText': t('mobileHelp'),
  }));
  return texts;
}
