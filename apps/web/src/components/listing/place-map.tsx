'use client';

import type { Map as MapLibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { circleRing } from '../../lib/geo';

const WORKER_URL = new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href;

/** Yaklaşık konum dairesinin yarıçapı: kesin adres gösterilmez (KVKK/GDPR). */
const RADIUS_METERS = 1500;

/**
 * Yaklaşık konum haritası (MapLibre GL). İşaretçi yok; birimin merkezi çevresinde daire.
 * Harita yüklenemezse (WebGL yok, karo sunucusuna erişilemiyor) sessizce gizlenir: konum
 * metni zaten sayfada yazılıdır.
 */
export default function PlaceMap({
  lat,
  lng,
  styleUrl,
  label,
}: {
  readonly lat: number;
  readonly lng: number;
  readonly styleUrl: string;
  readonly label: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void import('maplibre-gl')
      .then((maplibregl) => {
        if (cancelled || !container.current) return;
        // MapLibre 6 işçisini ana dosyanın yanında arar; paketleyicide yolu ayrıca verilir.
        maplibregl.setWorkerUrl(WORKER_URL);
        const instance = new maplibregl.Map({
          container: container.current,
          style: styleUrl,
          center: [lng, lat],
          zoom: 11,
          cooperativeGestures: true,
          attributionControl: { compact: true },
        });
        map.current = instance;
        instance.on('load', () => {
          instance.addSource('area', {
            type: 'geojson',
            data: {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Polygon', coordinates: [circleRing(lat, lng, RADIUS_METERS)] },
            },
          });
          instance.addLayer({
            id: 'area-fill',
            type: 'fill',
            source: 'area',
            paint: { 'fill-color': '#0d9488', 'fill-opacity': 0.2 },
          });
          instance.addLayer({
            id: 'area-line',
            type: 'line',
            source: 'area',
            paint: { 'line-color': '#0d9488', 'line-width': 2 },
          });
        });
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, [lat, lng, styleUrl]);

  if (failed) return null;
  return (
    <div
      ref={container}
      role="img"
      aria-label={label}
      className="h-64 w-full overflow-hidden rounded-lg border border-border"
    />
  );
}
