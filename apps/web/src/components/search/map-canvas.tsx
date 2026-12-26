'use client';

import type { Locale } from '@argus/types';
import { cn } from '@argus/ui';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { mapFeatures, mapFont, type MapPlace } from '../../lib/map-search';
import { loadMapLibre, useMapTexts } from '../map/maplibre';

const SOURCE = 'districts';
/** Seçili tek ilçede yakınlık. */
const DISTRICT_ZOOM = 9.5;

/**
 * Harita ve ilçe baloncukları. Yakın ilçeler uzaktan tek baloncukta toplanır; toplanan baloncuğa
 * basınca yakınlaşır, tek ilçeye basınca o ilçenin sayfası açılır. Harita açılamazsa yanındaki
 * liste aynı işi görür.
 */
export default function MapCanvas({
  places,
  selectedId,
  focusIds,
  hrefPattern,
  placeToken,
  styleUrl,
  locale,
}: {
  readonly places: readonly MapPlace[];
  readonly selectedId: string | null;
  /** Haritanın sığdırdığı ilçeler (seçili il); boşsa hepsi. */
  readonly focusIds: readonly string[] | null;
  /** İlçe sayfasının adresi; `placeToken` yerine ilçenin kimliği yazılır. */
  readonly hrefPattern: string;
  readonly placeToken: string;
  readonly styleUrl: string;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.search.mapView');
  const texts = useMapTexts();
  const router = useRouter();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  // Harita bir kez kurulur; olaylar her zaman son değerleri görür.
  const open = useRef((_id: string) => undefined as void);
  useEffect(() => {
    open.current = (id) => router.push(hrefPattern.replace(placeToken, id), { scroll: false });
  }, [router, hrefPattern, placeToken]);

  useEffect(() => {
    let cancelled = false;
    void loadMapLibre()
      .then((maplibregl) => {
        if (cancelled || !container.current) return;
        const color = (name: string) =>
          getComputedStyle(container.current!).getPropertyValue(name).trim();
        const instance = new maplibregl.Map({
          container: container.current,
          style: styleUrl,
          center: [30, 40.5],
          zoom: 5,
          cooperativeGestures: true,
          attributionControl: { compact: true },
          locale: texts,
        });
        map.current = instance;
        instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
        // Biçim gelmezse harita boş kalır: liste kullanılır. Tek karonun hatası önemsizdir.
        instance.on('error', () => {
          if (!instance.isStyleLoaded() && !instance.getSource(SOURCE)) setState('failed');
        });
        // Karoları beklemez: baloncuklar yavaş bağlantıda da hemen görünür.
        instance.once('style.load', () => {
          const font = mapFont(
            instance
              .getStyle()
              .layers.map((layer) => layer.type === 'symbol' && layer.layout?.['text-font']),
          );
          const textFont = font ? { 'text-font': font } : {};
          instance.addSource(SOURCE, {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
            cluster: true,
            clusterRadius: 46,
            clusterMaxZoom: 9,
            clusterProperties: { sum: ['+', ['get', 'count']] },
          });
          const total = ['coalesce', ['get', 'sum'], ['get', 'count']];
          const radius = (extra: number) =>
            [
              'interpolate',
              ['linear'],
              ['log10', ['max', 1, total]],
              0,
              14 + extra,
              4,
              34 + extra,
            ] as never;
          instance.addLayer({
            id: 'bubble-halo',
            type: 'circle',
            source: SOURCE,
            paint: {
              'circle-color': color('--argus-primary'),
              'circle-opacity': 0.25,
              'circle-radius': radius(7),
            },
          });
          instance.addLayer({
            id: 'bubble',
            type: 'circle',
            source: SOURCE,
            paint: {
              'circle-color': color('--argus-primary'),
              'circle-radius': radius(0),
              'circle-stroke-width': 2,
              'circle-stroke-color': '#ffffff',
            },
          });
          instance.addLayer({
            id: 'bubble-count',
            type: 'symbol',
            source: SOURCE,
            layout: {
              'text-field': [
                'coalesce',
                ['get', 'countLabel'],
                ['number-format', ['get', 'sum'], { locale }],
              ] as never,
              'text-size': 13,
              'text-allow-overlap': true,
              ...textFont,
            },
            paint: { 'text-color': color('--argus-primary-foreground') },
          });
          instance.addLayer({
            id: 'bubble-label',
            type: 'symbol',
            source: SOURCE,
            filter: ['has', 'label'],
            layout: {
              'text-field': ['get', 'label'],
              'text-size': 12,
              'text-anchor': 'top',
              'text-offset': [0, 2.2],
              'text-optional': true,
              ...textFont,
            },
            paint: {
              'text-color': '#1f2127',
              'text-halo-color': '#ffffff',
              'text-halo-width': 1.6,
            },
          });
          instance.on('click', 'bubble', (event) => {
            const feature = event.features?.[0];
            if (!feature) return;
            const { id, cluster_id: cluster } = feature.properties as {
              id?: string;
              cluster_id?: number;
            };
            if (id) return open.current(id);
            if (cluster === undefined || feature.geometry.type !== 'Point') return;
            const center = feature.geometry.coordinates as [number, number];
            void instance
              .getSource<GeoJSONSource>(SOURCE)
              ?.getClusterExpansionZoom(cluster)
              .then((zoom) => instance.easeTo({ center, zoom }));
          });
          instance.on('mouseenter', 'bubble', () => {
            instance.getCanvas().style.cursor = 'pointer';
          });
          instance.on('mouseleave', 'bubble', () => {
            instance.getCanvas().style.cursor = '';
          });
          setState('ready');
        });
      })
      // WebGL yok ya da kitaplık yüklenemedi.
      .catch(() => {
        if (!cancelled) setState('failed');
      });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, [styleUrl, texts, locale]);

  useEffect(() => {
    if (state !== 'ready') return;
    const source = map.current?.getSource<GeoJSONSource>(SOURCE);
    source?.setData(mapFeatures(places, locale) as never);
    map.current?.setPaintProperty('bubble', 'circle-stroke-color', [
      'case',
      ['==', ['get', 'id'], selectedId ?? ''],
      '#111318',
      '#ffffff',
    ]);
    map.current?.setPaintProperty('bubble', 'circle-stroke-width', [
      'case',
      ['==', ['get', 'id'], selectedId ?? ''],
      5,
      2,
    ]);
  }, [state, places, selectedId, locale]);

  // Seçim değişince harita oraya gider; süzgeç değişince kişinin bıraktığı yerde kalır.
  const focus = selectedId ?? focusIds?.join() ?? '';
  const known = useRef(places);
  useEffect(() => {
    known.current = places;
  }, [places]);
  useEffect(() => {
    const instance = map.current;
    if (state !== 'ready' || !instance) return;
    const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const chosen = selectedId ? known.current.find((place) => place.id === selectedId) : undefined;
    if (chosen) {
      const zoom = Math.max(DISTRICT_ZOOM, instance.getZoom());
      instance.easeTo({ center: [chosen.lng, chosen.lat], zoom, animate });
      return;
    }
    const wanted = focus ? new Set(focus.split(',')) : null;
    const shown = known.current.filter((place) => !wanted || wanted.has(place.id));
    if (shown.length === 0) return;
    const lngs = shown.map((place) => place.lng);
    const lats = shown.map((place) => place.lat);
    instance.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: 48, maxZoom: DISTRICT_ZOOM, animate },
    );
  }, [state, focus, selectedId]);

  if (state === 'failed') {
    return (
      <p
        role="status"
        className="rounded-2xl border border-border bg-card p-4 text-sm"
        data-testid="map-failed"
      >
        {t('failed')}
      </p>
    );
  }
  return (
    <div
      role="region"
      aria-label={t('label')}
      data-state={state}
      data-testid="map-canvas"
      className={cn(
        'h-[24rem] overflow-hidden rounded-2xl border border-border bg-muted text-black lg:h-[36rem]',
        state === 'loading' && 'animate-pulse motion-reduce:animate-none',
      )}
    >
      {/* Sınıfı değişmez: MapLibre bu öğeye kendi sınıflarını ekler, yeniden yazılırsa silinir. */}
      <div ref={container} className="size-full" />
    </div>
  );
}
