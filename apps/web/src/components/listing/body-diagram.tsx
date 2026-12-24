import { BODY_STATES, type BodyPartId, type BodyState } from '@argus/config';
import { cn } from '@argus/ui';
import type { KeyboardEvent } from 'react';

/** Üstten araç şemasında parçaların yeri (viewBox 0 0 240 440). */
const SHAPES: Readonly<Record<BodyPartId, string>> = {
  frontBumper: 'M66 14 H174 Q182 14 182 24 V40 H58 V24 Q58 14 66 14 Z',
  hood: 'M60 44 H180 V128 Q120 120 60 128 Z',
  roof: 'M68 180 H172 V276 H68 Z',
  trunk: 'M60 316 Q120 310 180 316 V386 H60 Z',
  rearBumper: 'M58 390 H182 V408 Q182 420 172 420 H68 Q58 420 58 408 Z',
  frontLeftFender: 'M30 50 Q30 44 38 44 H56 V130 H30 Z',
  frontLeftDoor: 'M30 134 H56 V222 H30 Z',
  rearLeftDoor: 'M30 226 H56 V314 H30 Z',
  rearLeftFender: 'M30 318 H56 V388 H38 Q30 388 30 380 Z',
  frontRightFender: 'M184 44 H202 Q210 44 210 50 V130 H184 Z',
  frontRightDoor: 'M184 134 H210 V222 H184 Z',
  rearRightDoor: 'M184 226 H210 V314 H184 Z',
  rearRightFender: 'M184 318 H210 V380 Q210 388 202 388 H184 Z',
};

/** Durum renkleri palet belirteçlerinden (sabit hex yok). */
const FILL: Readonly<Record<BodyState, string>> = {
  original: 'fill-trust/45 stroke-trust',
  localPaint: 'fill-price/80 stroke-price',
  painted: 'fill-info-foreground/80 stroke-info-foreground',
  replaced: 'fill-danger/85 stroke-danger',
};
const UNKNOWN = 'fill-muted/40 stroke-border [stroke-dasharray:4_3]';

export interface BodyDiagramLabels {
  readonly title: string;
  readonly unknown: string;
  readonly parts: Readonly<Record<BodyPartId, string>>;
  readonly states: Readonly<Record<BodyState, string>>;
}

/**
 * Boya/değişen şeması (giydirme b2): üstten araç, 13 parça; her parça durum rengiyle. `onToggle`
 * verilirse (sihirbaz) parçalar düğmedir: tıklama ve Enter/Boşluk durumu değiştirir.
 * Sunucu ve istemci bileşenleri ortak kullanır; metinler dışarıdan gelir.
 */
export function BodyDiagram({
  states,
  labels,
  onToggle,
  className,
}: {
  readonly states: Partial<Record<BodyPartId, BodyState>>;
  readonly labels: BodyDiagramLabels;
  readonly onToggle?: (part: BodyPartId) => void;
  readonly className?: string;
}) {
  const keyDown = (part: BodyPartId) => (event: KeyboardEvent<SVGPathElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onToggle?.(part);
    }
  };
  return (
    <div className={cn('flex flex-col items-center gap-3 sm:flex-row sm:items-start', className)}>
      <svg
        viewBox="0 0 240 440"
        className="h-auto w-48 shrink-0"
        role="group"
        aria-label={labels.title}
        data-testid="body-diagram"
      >
        {/* Tekerlekler ve camlar: yalnızca görünüm. */}
        <g aria-hidden className="fill-foreground/25">
          {[
            [18, 72],
            [214, 72],
            [18, 330],
            [214, 330],
          ].map(([x, y]) => (
            <rect key={`${x}-${y}`} x={x} y={y} width={8} height={44} rx={3} />
          ))}
        </g>
        <g aria-hidden className="fill-foreground/10 stroke-border">
          <path d="M64 134 Q120 126 176 134 L170 176 H70 Z" />
          <path d="M70 280 H170 L176 312 Q120 306 64 312 Z" />
        </g>
        {(Object.keys(SHAPES) as BodyPartId[]).map((part) => {
          const state = states[part];
          const label = `${labels.parts[part]}: ${state ? labels.states[state] : labels.unknown}`;
          return (
            <path
              key={part}
              d={SHAPES[part]}
              data-part={part}
              data-state={state ?? 'unknown'}
              strokeWidth={2}
              className={cn(
                state ? FILL[state] : UNKNOWN,
                'transition-[fill] duration-150 motion-reduce:transition-none',
                onToggle &&
                  'cursor-pointer outline-none hover:brightness-125 focus-visible:stroke-ring focus-visible:[stroke-width:4]',
              )}
              role={onToggle ? 'button' : 'img'}
              aria-label={label}
              tabIndex={onToggle ? 0 : undefined}
              onClick={onToggle ? () => onToggle(part) : undefined}
              onKeyDown={onToggle ? keyDown(part) : undefined}
            >
              <title>{label}</title>
            </path>
          );
        })}
      </svg>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs sm:flex-col" data-testid="body-legend">
        {BODY_STATES.map((state) => (
          <li key={state} className="flex items-center gap-2">
            <svg aria-hidden viewBox="0 0 12 12" width={12} height={12}>
              <rect x={1} y={1} width={10} height={10} rx={2} className={FILL[state]} />
            </svg>
            {labels.states[state]}
          </li>
        ))}
        <li className="flex items-center gap-2 text-muted-foreground">
          <svg aria-hidden viewBox="0 0 12 12" width={12} height={12}>
            <rect x={1} y={1} width={10} height={10} rx={2} className={UNKNOWN} />
          </svg>
          {labels.unknown}
        </li>
      </ul>
    </div>
  );
}
