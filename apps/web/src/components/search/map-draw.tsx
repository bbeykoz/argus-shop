'use client';

import {
  AREA_POINTS_MIN,
  encodeArea,
  insideArea,
  simplifyArea,
  type AreaPoint,
} from '@argus/config';
import { formatCount } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { Button } from '@argus/ui';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { MapPlace } from '../../lib/map-search';

/** Çizgi, parmağın yolundan en çok bu kadar piksel ayrılır. */
const TOLERANCE = 3;
/** Bundan yakın noktalar atlanır: yavaş çizimde yüzlerce nokta birikmez. */
const STEP = 2;
/** Bundan küçük çizim yanlışlıkla dokunmadır. */
const SMALLEST = 24;

const path = (points: readonly AreaPoint[]) =>
  points.map(({ lat, lng }, i) => `${i === 0 ? 'M' : 'L'}${lng} ${lat}`).join('');

/**
 * Haritanın üstündeki çizim katmanı (ADR-0142): parmakla ya da fareyle bir çevre çizilir, bırakınca
 * kapanır. Çizerken içeride kalan ilan sayısı canlı yazılır. Noktalar ekran pikselidir (`lat` düşey,
 * `lng` yatay); bırakınca konuma çevrilir.
 */
export function MapDraw({
  map,
  places,
  locale,
  onDone,
  onCancel,
}: {
  readonly map: MapLibreMap;
  readonly places: readonly MapPlace[];
  readonly locale: Locale;
  readonly onDone: (area: string) => void;
  readonly onCancel: () => void;
}) {
  const t = useTranslations('web.search.mapView');
  const [points, setPoints] = useState<readonly AreaPoint[]>([]);
  // Son noktalar burada: bırakma olayı, ekrana henüz yazılmamış noktaları da görür.
  const trail = useRef<AreaPoint[] | null>(null);
  const cancel = useRef(onCancel);
  useEffect(() => {
    cancel.current = onCancel;
  }, [onCancel]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Harita çizim boyunca kıpırdamaz: ilçelerin ekrandaki yeri bir kez hesaplanır.
  const onScreen = useMemo(
    () =>
      places.map(({ lng, lat, count }) => {
        const { x, y } = map.project([lng, lat]);
        return { lat: y, lng: x, count };
      }),
    [map, places],
  );
  const count = onScreen
    .filter((place) => insideArea(place, points))
    .reduce((sum, place) => sum + place.count, 0);

  const pointOf = (event: PointerEvent<SVGSVGElement>): AreaPoint => {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      lat: Math.min(box.height, Math.max(0, event.clientY - box.top)),
      lng: Math.min(box.width, Math.max(0, event.clientX - box.left)),
    };
  };
  const finish = () => {
    const drawn = trail.current;
    if (!drawn) return;
    trail.current = null;
    const lats = drawn.map((point) => point.lat);
    const lngs = drawn.map((point) => point.lng);
    const size = Math.max(
      Math.max(...lats) - Math.min(...lats),
      Math.max(...lngs) - Math.min(...lngs),
    );
    const area = simplifyArea(drawn, TOLERANCE);
    if (size < SMALLEST || area.length < AREA_POINTS_MIN) {
      setPoints([]);
      return;
    }
    onDone(
      encodeArea(
        area.map(({ lat, lng }) => {
          const place = map.unproject([lng, lat]).wrap();
          return { lat: place.lat, lng: place.lng };
        }),
      ),
    );
  };

  return (
    <div className="absolute inset-0 z-10" data-testid="map-draw-layer">
      <svg
        aria-hidden
        className="size-full cursor-crosshair touch-none bg-black/10"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          trail.current = [pointOf(event)];
          setPoints(trail.current);
        }}
        onPointerMove={(event) => {
          const last = trail.current?.at(-1);
          if (!trail.current || !last || !event.isPrimary) return;
          const point = pointOf(event);
          if (Math.hypot(point.lat - last.lat, point.lng - last.lng) < STEP) return;
          trail.current = [...trail.current, point];
          setPoints(trail.current);
        }}
        onPointerUp={finish}
        onPointerCancel={() => {
          trail.current = null;
          setPoints([]);
        }}
      >
        {points.length > 1 ? (
          <>
            <path d={`${path(points)}Z`} className="fill-primary/25" fillRule="evenodd" />
            <path
              d={path(points)}
              fill="none"
              className="stroke-white"
              strokeWidth={7}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={path(points)}
              fill="none"
              className="stroke-primary"
              strokeWidth={4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : null}
      </svg>
      <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2">
        <p
          role="status"
          className="rounded-full bg-card px-3 py-1.5 text-sm font-medium text-foreground shadow-md"
          data-testid="map-draw-hint"
        >
          {count > 0 ? t('drawCount', { count, label: formatCount(count, locale) }) : t('drawHint')}
        </p>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="pointer-events-auto shadow-md"
          onClick={onCancel}
          data-testid="map-draw-cancel"
        >
          {t('drawCancel')}
        </Button>
      </div>
    </div>
  );
}
