import { avatarColor } from '@argus/ui';
import type { GarageShape } from '../../lib/garage';

/** Aracın yandan çizimi: gövde, camlar ve tekerlekler. */
const BODIES: Readonly<
  Record<
    Exclude<GarageShape, 'home' | 'motorcycle'>,
    { readonly body: string; readonly glass: readonly string[] }
  >
> = {
  car: {
    body: 'M62 150V133Q62 119 80 115L122 108Q150 77 188 77H236Q266 77 290 107L326 114Q342 118 342 133V150Z',
    glass: ['M138 107Q158 85 188 85H204V107Z', 'M212 85H234Q256 85 276 107H212Z'],
  },
  suv: {
    body: 'M60 150V122Q60 110 74 107L112 101L138 67Q142 63 150 63H300Q312 63 318 73L332 105Q342 109 342 122V150Z',
    glass: [
      'M126 101L146 73H204V101Z',
      'M212 73H262V101H212Z',
      'M270 73H299Q305 73 309 81L318 101H270Z',
    ],
  },
  van: {
    body: 'M58 150V114Q60 103 72 99L98 93L124 59Q128 55 136 55H330Q342 55 342 67V150Z',
    glass: ['M112 93L134 65H170V93Z', 'M180 65H226V93H180Z'],
  },
};
const WHEELS = [118, 286] as const;

/**
 * Garaj ya da ev sahnesi (ADR-0141): araçta kepenk açılır ve araç ışığın altında görünür, evde
 * pencerenin ışığı yanar. "Hareketi azalt" tercihinde son hâliyle durur. Yalnızca süstür.
 */
export function GarageScene({
  shape,
  seed,
  closed = false,
}: {
  readonly shape: GarageShape;
  /** Aracın ya da binanın rengi bundan seçilir. */
  readonly seed: string;
  /** Boş garaj: kepenk aralık kalır. */
  readonly closed?: boolean;
}) {
  const color = avatarColor(seed);
  return (
    <div aria-hidden className="garage-scene" data-shape={shape}>
      {/* Çizim kesilmez; geniş kartta duvar, zemin ve gökyüzü iki yana uzar. */}
      <svg
        viewBox="0 0 400 200"
        preserveAspectRatio="xMidYMax meet"
        className="size-full overflow-visible"
      >
        {shape === 'home' ? <Home color={color} /> : <Vehicle shape={shape} color={color} />}
      </svg>
      {shape === 'home' ? null : (
        <span className="garage-door" data-closed={closed ? '' : undefined} />
      )}
    </div>
  );
}

function Vehicle({
  shape,
  color,
}: {
  readonly shape: Exclude<GarageShape, 'home'>;
  readonly color: string;
}) {
  return (
    <>
      <rect x="-600" y="-200" width="1600" height="400" fill="#2b3038" />
      <path d="M-600 -200H1000V26H-600Z" fill="#23272e" />
      {/* Raflar ve alet panosu. */}
      <path d="M18 66H88M18 100H88" stroke="#4a515c" strokeWidth="4" />
      <path
        d="M24 48h12v16H24zM42 54h16v10H42zM64 44h10v20H64zM26 84h18v14H26zM52 88h10v10H52zM70 80h12v18H70z"
        fill="#5b6472"
      />
      <path
        d="M322 46v26M336 46v18M350 46v30M364 46v20"
        stroke="#6b7482"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {/* Tavan lambaları ve ışığı. */}
      <path d="M96 26L52 164H188L144 26ZM256 26L212 164H348L304 26Z" fill="#fde68a" opacity=".1" />
      <path d="M96 22H144V28H96ZM256 22H304V28H256Z" fill="#fff3c4" />
      <path d="M-600 160H1000V200H-600Z" fill="#3a404a" />
      <ellipse cx="202" cy="170" rx="156" ry="9" fill="#000" opacity=".35" />
      {shape === 'motorcycle' ? <Motorcycle color={color} /> : <Car shape={shape} color={color} />}
    </>
  );
}

function Car({ shape, color }: { readonly shape: keyof typeof BODIES; readonly color: string }) {
  const { body, glass } = BODIES[shape];
  return (
    <>
      <path d={body} fill={color} stroke="#fff" strokeOpacity=".35" strokeWidth="1.5" />
      {glass.map((d) => (
        <path key={d} d={d} fill="#cfe6ff" opacity=".85" />
      ))}
      <path d="M62 138H342" stroke="#000" strokeOpacity=".25" strokeWidth="2" />
      <path d="M62 122h14v8H62z" fill="#fff7d6" />
      <path d="M330 120h12v9H330z" fill="#ff6b5e" />
      {WHEELS.map((x) => (
        <g key={x}>
          <circle cx={x} cy="150" r="20" fill="#14171b" />
          <circle cx={x} cy="150" r="10" fill="#aab3bf" />
          <circle cx={x} cy="150" r="3" fill="#14171b" />
        </g>
      ))}
    </>
  );
}

function Motorcycle({ color }: { readonly color: string }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {[136, 268].map((x) => (
        <g key={x}>
          <circle cx={x} cy="140" r="28" stroke="#14171b" strokeWidth="10" />
          <circle cx={x} cy="140" r="6" fill="#aab3bf" />
        </g>
      ))}
      <path
        d="M136 140L166 84L150 76M166 92L206 138H268L232 100"
        stroke="#8b95a3"
        strokeWidth="7"
      />
      <path
        d="M166 90Q190 74 220 92L262 88L282 98L230 112H184Z"
        fill={color}
        stroke="#fff"
        strokeOpacity=".35"
      />
      <path d="M190 116h34v26h-34z" fill="#5b6472" />
      <path d="M226 140h62" stroke="#aab3bf" strokeWidth="6" />
      <circle cx="160" cy="92" r="7" fill="#fff7d6" />
    </g>
  );
}

const FLOORS = [0, 1, 2, 3];
const COLUMNS = [0, 1, 2];
/** Uzaktaki binalar geniş kartta iki yanda sürer. */
const SKYLINE = [-400, 0, 400];

function Home({ color }: { readonly color: string }) {
  return (
    <>
      <rect x="-600" y="-200" width="1600" height="400" fill="#1b2440" />
      <circle cx="330" cy="42" r="16" fill="#fdf3d0" />
      <circle cx="323" cy="38" r="14" fill="#1b2440" />
      <path
        d="M40 34h2v2h-2zM88 58h2v2h-2zM120 24h2v2h-2zM292 78h2v2h-2zM370 84h2v2h-2zM60 88h2v2h-2z"
        fill="#fff"
      />
      {SKYLINE.map((x) => (
        <path
          key={x}
          transform={`translate(${x})`}
          d="M0 200V128H34V104H74V128H96V112H128V200ZM272 200V120H304V96H346V120H372V108H400V200Z"
          fill="#26325a"
        />
      ))}
      <path d="M-600 180H1000V200H-600Z" fill="#2f3b2f" />
      <path
        d="M142 180V34H258V180Z"
        fill={color}
        stroke="#fff"
        strokeOpacity=".3"
        strokeWidth="1.5"
      />
      <path d="M136 28H264V38H136Z" fill="#0f172a" opacity=".55" />
      {FLOORS.flatMap((floor) =>
        COLUMNS.map((column) => {
          const mine = floor === 1 && column === 1;
          return (
            <rect
              key={`${floor}-${column}`}
              x={154 + column * 34}
              y={48 + floor * 32}
              width="24"
              height="20"
              rx="2"
              fill={mine ? '#fde68a' : '#0f172a'}
              fillOpacity={mine ? 1 : 0.45}
              className={mine ? 'garage-window' : undefined}
            />
          );
        }),
      )}
      <path d="M100 180v-18M306 180v-18" stroke="#5b4636" strokeWidth="5" />
      <path d="M100 126a18 20 0 1 0 .1 0ZM306 126a18 20 0 1 0 .1 0Z" fill="#3f6b45" />
    </>
  );
}
