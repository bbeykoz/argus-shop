'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { axisWidth } from './trend.js';

export interface TrendPoint {
  readonly day: string;
  /** Gün etiketi (`gg.aa.yyyy`). */
  readonly label: string;
  /** Değer; veri yoksa `null` (çizgide boşluk). */
  readonly value: number | null;
  /** Biçimli değer (ipucu ve uç etiketi). */
  readonly text: string;
}

export interface TrendTick {
  readonly value: number;
  readonly label: string;
}

const HEIGHT = 160;
const PAD = { top: 12, right: 12, bottom: 4 };
const BAR_MAX = 24;
const GAP = 2;

/**
 * Tek seri günlük grafik (ADR-0063; veri görselleştirme kuralları): çizgi 2px ve %10 alan dolgusu
 * ya da ince sütunlar (en çok 24px, taban çizgisine oturan, üstü 4px yuvarlak, aralarında 2px).
 * Seri başlıkta adlandırılır (tek seri: lejant yok). Yatay çizgiler soluk ve kesintisiz.
 * Üzerine gelince ya da klavyeyle (← →) gün seçilir: çizgide dikey kılavuz, sütunda vurgu,
 * ipucunda önce değer sonra gün. Her değer ayrıca tablo görünümündedir.
 */
export function TrendChart({
  title,
  kind,
  points,
  ticks,
  max,
  emptyLabel,
  testId,
}: {
  readonly title: string;
  readonly kind: 'line' | 'column';
  readonly points: readonly TrendPoint[];
  /** Yatay çizgiler (0, yarı, üst sınır), biçimli etiketle. */
  readonly ticks: readonly TrendTick[];
  readonly max: number;
  readonly emptyLabel: string;
  readonly testId: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const tooltipId = useId();

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const empty = points.every((p) => !p.value);
  const left = axisWidth(ticks.map((tick) => tick.label));
  const plotWidth = Math.max(0, width - left - PAD.right);
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const band = points.length > 0 ? plotWidth / points.length : 0;
  const x = (index: number) => left + band * index + band / 2;
  const y = (value: number) => PAD.top + plotHeight - (Math.min(value, max) / max) * plotHeight;
  const base = PAD.top + plotHeight;

  const pick = (clientX: number) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect || band === 0) return;
    const index = Math.floor((clientX - rect.left - left) / band);
    setActive(Math.max(0, Math.min(points.length - 1, index)));
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const step = event.key === 'ArrowLeft' ? -1 : 1;
    setActive((current) =>
      Math.max(0, Math.min(points.length - 1, (current ?? points.length - 1) + step)),
    );
  };

  // Çizgi: veri olmayan gün çizgiyi böler.
  const segments: { index: number; value: number }[][] = [];
  if (kind === 'line') {
    let segment: { index: number; value: number }[] = [];
    points.forEach((p, index) => {
      if (p.value === null) {
        if (segment.length) segments.push(segment);
        segment = [];
      } else segment.push({ index, value: p.value });
    });
    if (segment.length) segments.push(segment);
  }
  const lastIndex = points.findLastIndex((p) => p.value !== null);
  const last = lastIndex >= 0 ? points[lastIndex] : undefined;
  const current = active === null ? undefined : points[active];
  const barWidth = Math.max(1, Math.min(BAR_MAX, band - GAP));

  return (
    <figure className="flex flex-col gap-2" data-testid={testId}>
      <figcaption className="text-sm font-semibold">{title}</figcaption>
      {empty ? (
        <p className="text-sm text-muted-foreground">{emptyLabel}</p>
      ) : (
        <div ref={box} className="relative" style={{ height: HEIGHT }}>
          {width > 0 ? (
            <svg
              width={width}
              height={HEIGHT}
              role="img"
              aria-label={title}
              aria-describedby={current ? tooltipId : undefined}
              tabIndex={0}
              className="touch-none rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
              onPointerMove={(event: PointerEvent) => pick(event.clientX)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive((value) => value ?? lastIndex)}
              onBlur={() => setActive(null)}
              onKeyDown={onKey}
            >
              {ticks.map((tick) => (
                <g key={tick.value}>
                  <line
                    x1={left}
                    x2={width - PAD.right}
                    y1={y(tick.value)}
                    y2={y(tick.value)}
                    className="stroke-border"
                    strokeWidth={1}
                    shapeRendering="crispEdges"
                  />
                  <text
                    x={left - 6}
                    y={y(tick.value)}
                    textAnchor="end"
                    dominantBaseline="middle"
                    className="fill-muted-foreground text-[11px] tabular-nums"
                  >
                    {tick.label}
                  </text>
                </g>
              ))}
              {kind === 'column'
                ? points.map((p, index) => {
                    if (!p.value) return null;
                    const top = y(p.value);
                    const start = x(index) - barWidth / 2;
                    const r = Math.min(4, barWidth / 2, base - top);
                    return (
                      <path
                        key={p.day}
                        d={`M${start},${base}V${top + r}Q${start},${top} ${start + r},${top}H${start + barWidth - r}Q${start + barWidth},${top} ${start + barWidth},${top + r}V${base}Z`}
                        className={active === index ? 'fill-chart' : 'fill-chart/80'}
                      />
                    );
                  })
                : segments.map((segment) => {
                    const line = segment
                      .map((p, i) => `${i ? 'L' : 'M'}${x(p.index)},${y(p.value)}`)
                      .join('');
                    const first = segment[0]!;
                    const end = segment.at(-1)!;
                    return (
                      <g key={first.index}>
                        <path
                          d={`${line}L${x(end.index)},${base}L${x(first.index)},${base}Z`}
                          className="fill-chart"
                          fillOpacity={0.1}
                        />
                        <path
                          d={line}
                          className="stroke-chart"
                          fill="none"
                          strokeWidth={2}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                        />
                      </g>
                    );
                  })}
              {kind === 'line' && current && active !== null ? (
                <line
                  x1={x(active)}
                  x2={x(active)}
                  y1={PAD.top}
                  y2={base}
                  className="stroke-muted-foreground"
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
              ) : null}
              {kind === 'line' && last && last.value !== null ? (
                <circle
                  cx={x(lastIndex)}
                  cy={y(last.value)}
                  r={4}
                  className="fill-chart stroke-card"
                  strokeWidth={2}
                />
              ) : null}
              {kind === 'line' && current && current.value !== null && active !== null ? (
                <circle
                  cx={x(active)}
                  cy={y(current.value)}
                  r={4}
                  className="fill-chart stroke-card"
                  strokeWidth={2}
                />
              ) : null}
            </svg>
          ) : null}
          {current && active !== null ? (
            <div
              id={tooltipId}
              role="status"
              className="pointer-events-none absolute top-0 z-10 flex -translate-x-1/2 flex-col gap-0.5 rounded-md border border-border bg-card px-2 py-1 text-xs shadow-md"
              style={{
                left: Math.min(Math.max(x(active), 60), Math.max(60, width - 60)),
              }}
              data-testid={`${testId}-tooltip`}
            >
              <span className="flex items-center gap-1.5 font-semibold tabular-nums">
                <span aria-hidden className="inline-block h-0.5 w-3 rounded-full bg-chart" />
                {current.text}
              </span>
              <span className="text-muted-foreground">{current.label}</span>
            </div>
          ) : null}
        </div>
      )}
      {!empty && points[0] && last ? (
        <div
          className="flex justify-between text-xs text-muted-foreground"
          style={{ paddingLeft: left }}
        >
          <span>{points[0].label}</span>
          <span>
            {points.at(-1)?.label}
            {kind === 'line' ? ` · ${last.text}` : ''}
          </span>
        </div>
      ) : null}
    </figure>
  );
}
