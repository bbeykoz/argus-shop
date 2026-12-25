import type { PropertyTabId } from '@argus/config';
import type { ReactNode } from 'react';

/**
 * Emlak panelinin arkasındaki çizimler (giydirme b4): sekme başına bir sahne, kendi çizimimiz.
 * Renkler `globals.css`'teki `--scene-*` değişkenlerinden gelir: gece temasında gökyüzü kararır,
 * pencereler ve lambalar yanar. Süs öğesidir; ekran okuyucu görmez.
 */
const WIDTH = 1200;
const HEIGHT = 460;

const c = (name: string) => `var(--scene-${name})`;
const range = (length: number) => Array.from({ length }, (_, i) => i);
/** Hangi pencerenin gece yandığı: her çizimde aynı, düzensiz görünen dağılım. */
const lit = (row: number, column: number) => (row * 7 + column * 11 + row * column * 3) % 5 < 3;

function Sky({ id }: { readonly id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: c('sky-top') }} />
          <stop offset="0.7" style={{ stopColor: c('sky-low') }} />
        </linearGradient>
      </defs>
      <rect width={WIDTH} height={HEIGHT} fill={`url(#${id}-sky)`} />
      <g className="scene-stars" fill="#fff">
        {range(34).map((i) => (
          <circle key={i} cx={(i * 197) % WIDTH} cy={(i * 53) % 190} r={i % 4 === 0 ? 1.8 : 1.1} />
        ))}
      </g>
    </>
  );
}

/** Gündüz güneş, gece ay (gölge dairesi ayı hilal yapar). */
function Sun({ x, y, r = 34 }: { readonly x: number; readonly y: number; readonly r?: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r * 1.9} fill={c('sun')} opacity={0.18} />
      <circle cx={x} cy={y} r={r} fill={c('sun')} />
      <circle className="scene-moon" cx={x + r * 0.45} cy={y - r * 0.2} r={r * 0.85} />
    </g>
  );
}

/** Lamba ışığı: kenara doğru söner. */
function Glow({
  id,
  x,
  y,
  r,
}: {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly r: number;
}) {
  return (
    <g className="scene-glow">
      <defs>
        <radialGradient id={id}>
          <stop offset="0" style={{ stopColor: c('lamp') }} />
          <stop offset="1" style={{ stopColor: c('lamp') }} stopOpacity={0} />
        </radialGradient>
      </defs>
      <circle cx={x} cy={y} r={r} fill={`url(#${id})`} />
    </g>
  );
}

function Cloud({ x, y, s = 1 }: { readonly x: number; readonly y: number; readonly s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path
        className="scene-cloud"
        d="M10 40a18 18 0 013-36 26 26 0 0148-6 20 20 0 0132 12 15 15 0 012 30z"
        fill={c('cloud')}
      />
    </g>
  );
}

function Tree({ x, y, s = 1 }: { readonly x: number; readonly y: number; readonly s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-4 0h8l-2-46h-4z" fill={c('trunk')} />
      <circle cy={-62} r={30} fill={c('leaf')} />
      <circle cx={-20} cy={-46} r={20} fill={c('leaf-dark')} />
      <circle cx={20} cy={-44} r={18} fill={c('leaf-light')} />
    </g>
  );
}

function Palm({
  x,
  y,
  s = 1,
  flip = false,
}: {
  readonly x: number;
  readonly y: number;
  readonly s?: number;
  readonly flip?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <path d="M-7 0C-4-60 6-110 28-158l9 4C18-104 8-58 8 0z" fill={c('trunk')} />
      <g className="scene-sway" style={{ transformOrigin: '32px -158px' }}>
        <path
          d="M32-158c-28-26-62-24-82 0 30-8 56-6 82 0zM32-158c-10-34-38-50-68-44 28 10 48 24 68 44zM32-158c6-36 32-54 64-46-28 8-46 24-64 46zM32-158c26-24 58-22 78 4-28-10-52-10-78-4z"
          fill={c('leaf')}
        />
        <path
          d="M32-158c-24-4-44 14-50 42 16-20 32-32 50-42zM32-158c24-2 44 16 48 44-14-22-30-34-48-44z"
          fill={c('leaf-dark')}
        />
      </g>
    </g>
  );
}

function Windows({
  x,
  y,
  rows,
  columns,
  w = 14,
  h = 16,
  gapX = 10,
  gapY = 12,
}: {
  readonly x: number;
  readonly y: number;
  readonly rows: number;
  readonly columns: number;
  readonly w?: number;
  readonly h?: number;
  readonly gapX?: number;
  readonly gapY?: number;
}) {
  return range(rows).map((row) =>
    range(columns).map((column) => (
      <rect
        key={`${row}-${column}`}
        x={x + column * (w + gapX)}
        y={y + row * (h + gapY)}
        width={w}
        height={h}
        rx={1.5}
        fill={c(lit(row, column) ? 'window-lit' : 'window')}
      />
    )),
  );
}

/** Salon: bahçeye bakan geniş pencere, perdeler, ayaklı lamba, koltuk. */
function Housing() {
  return (
    <>
      <rect width={WIDTH} height={HEIGHT} fill={c('room')} />
      <svg x={330} y={-40} width={540} height={330} viewBox="0 0 540 330">
        <Sky id="housing" />
        <Sun x={430} y={104} r={26} />
        <Cloud x={60} y={92} s={0.9} />
        <path d="M0 214c70-34 150-40 230-14s210 20 310-20v150H0z" fill={c('hill')} />
        <path d="M0 250c120-24 260-22 540-6v86H0z" fill={c('grass')} />
        <Tree x={110} y={262} s={1.1} />
        <Tree x={182} y={256} s={0.8} />
        <Tree x={462} y={262} s={1.25} />
      </svg>
      <g fill="none" stroke={c('frame')} strokeWidth={12}>
        <path d="M330-40h540v330H330zM510-40v330M690-40v330M330 70h540" />
      </g>
      <path d="M296-10h52c4 120-2 220-34 320h-46c26-90 34-200 28-320z" fill={c('cloth')} />
      <path d="M904-10h-52c-4 120 2 220 34 320h46c-26-90-34-200-28-320z" fill={c('cloth')} />
      <rect x={268} y={-14} width={664} height={10} rx={5} fill={c('trunk')} />
      <rect y={318} width={WIDTH} height={142} fill={c('floor')} />
      <path d="M0 318h1200v6H0z" fill={c('floor-line')} />
      {/* Tablo ve raf */}
      <rect x={82} y={58} width={132} height={92} rx={3} fill={c('frame')} />
      <rect x={91} y={67} width={114} height={74} fill={c('sky-low')} />
      <path d="M91 141l36-40 24 22 20-26 34 44z" fill={c('accent')} />
      <g fill={c('trunk')}>
        <path d="M1002 78h146v9h-146zM1002 142h146v9h-146z" />
      </g>
      <g>
        <path d="M1016 44h12v34h-12zM1050 40h11v38h-11z" fill={c('accent')} />
        <path d="M1030 38h9v40h-9zM1063 48h12v30h-12z" fill={c('cloth')} />
        <path d="M1041 46h7v32h-7z" fill={c('leaf')} />
        <circle cx={1116} cy={62} r={16} fill={c('leaf')} />
        <path d="M1106 64h20l-4 14h-12z" fill={c('frame')} />
        <path d="M1020 108h30v34h-30z" fill={c('frame')} />
        <path d="M1078 118h44v24h-44z" fill={c('leaf-dark')} />
      </g>
      {/* Ayaklı lamba */}
      <Glow id="floor-lamp" x={236} y={176} r={150} />
      <path d="M233 196h6v150h-6zM214 344h44v6h-44z" fill={c('trunk')} />
      <path d="M212 160h48l14 44h-76z" fill={c('lamp')} />
      <path
        d="M404 270c0-14 10-22 24-22h344c14 0 24 8 24 22v80H404z"
        fill={c('accent')}
        opacity={0.95}
      />
    </>
  );
}

/** Ofis: cam cephe, şehir silueti, sarkıt lambalar, masalar. */
function Commercial() {
  const towers = [
    [30, 120, 96, 7],
    [140, 60, 82, 9],
    [236, 150, 110, 6],
    [372, 30, 88, 11],
    [474, 104, 120, 8],
    [612, 70, 76, 9],
    [704, 138, 104, 6],
    [824, 44, 92, 10],
    [930, 116, 120, 7],
    [1066, 78, 96, 9],
  ] as const;
  return (
    <>
      <Sky id="commercial" />
      <Sun x={560} y={62} r={28} />
      <Cloud x={250} y={56} s={1.1} />
      <Cloud x={760} y={32} s={0.8} />
      {towers.map(([x, y, w, rows], i) => (
        <g key={x}>
          <rect x={x} y={y} width={w} height={HEIGHT - y} fill={c(i % 2 ? 'tower' : 'tower-far')} />
          <Windows
            x={x + 10}
            y={y + 14}
            rows={rows}
            columns={Math.floor((w - 12) / 22)}
            w={12}
            h={14}
          />
        </g>
      ))}
      {/* Cephe doğramaları ve tavan */}
      <g fill={c('frame')}>
        {range(7).map((i) => (
          <rect key={i} x={i * 200 - 5} width={10} height={330} />
        ))}
        <rect y={318} width={WIDTH} height={12} />
        <rect width={WIDTH} height={16} />
      </g>
      <path d="M0 16l200 0L60 318H0zM620 16h70L520 318h-90z" fill="#fff" opacity={0.07} />
      {range(4).map((i) => (
        <g key={i} transform={`translate(${190 + i * 275} 0)`}>
          <Glow id={`pendant-${i}`} x={0} y={98} r={105} />
          <path d="M-1.5 16h3v50h-3z" fill={c('ink')} />
          <path d="M-34 96c2-20 16-32 34-32s32 12 34 32z" fill={c('ink')} />
          <ellipse cy={96} rx={34} ry={5} fill={c('lamp')} />
        </g>
      ))}
      <rect y={330} width={WIDTH} height={130} fill={c('floor')} />
      {range(4).map((i) => (
        <g key={i} transform={`translate(${90 + i * 290} 0)`}>
          <path d="M20 196h84v54H20zM56 250h12v18H56z" fill={c('ink')} />
          <path d="M25 201h74v44H25z" fill={c('window-lit')} opacity={0.85} />
          <path d="M-20 268h230v12H-20z" fill={c('trunk')} />
          <path d="M146 214c0-10 8-16 18-16s18 6 18 16v54h-36z" fill={c('accent')} />
        </g>
      ))}
    </>
  );
}

/** Arazi: dağlar, sürülmüş tarlalar, köşeleri kazıklı parsel ve üstünde yer işareti. */
function Land() {
  return (
    <>
      <Sky id="land" />
      <Sun x={930} y={72} r={36} />
      <Cloud x={150} y={64} s={1.3} />
      <Cloud x={620} y={38} s={0.9} />
      <path
        d="M0 210l150-118 96 76 130-122 168 144 122-86 170 118 134-96 230 130v110H0z"
        fill={c('mountain')}
      />
      <path
        d="M376 46l52 45-26 10-24-14-28 12-12-19zM150 92l36 28-22 4-16-10-20 8-12-3z"
        fill={c('snow')}
      />
      <path d="M0 226c180-52 360-44 560-12s420 24 640-26v272H0z" fill={c('hill')} />
      <path d="M0 262c220-46 470-30 720-14 180 12 340 4 480-24v236H0z" fill={c('field')} />
      <g fill="none" stroke={c('field-line')} strokeWidth={5} opacity={0.8}>
        {range(9).map((i) => (
          <path
            key={i}
            d={`M${-60 + i * 62} 460C${40 + i * 58} 380 ${140 + i * 42} 310 ${250 + i * 24} 252`}
          />
        ))}
      </g>
      {/* Parsel */}
      <path className="scene-plot" d="M560 248l330-22 150 96-420 44z" />
      {[
        [560, 248],
        [890, 226],
        [1040, 322],
        [620, 366],
      ].map(([x, y]) => (
        <path key={x} d={`M${x! - 4} ${y! + 6}v-34h8v34z`} fill={c('accent')} />
      ))}
      <g className="scene-pin">
        <path d="M776 246c-24-34-42-56-42-82a42 42 0 0184 0c0 26-18 48-42 82z" fill={c('accent')} />
        <circle cx={776} cy={163} r={16} fill={c('snow')} />
      </g>
      <Tree x={478} y={252} s={1.1} />
      <Tree x={92} y={246} s={0.9} />
      <Tree x={1130} y={250} s={1.35} />
      <Tree x={1078} y={240} s={0.75} />
    </>
  );
}

const FLOOR = 24;
/** Panelin üstünde görünen en az ve en çok kat. */
const FLOORS = { min: 7, max: 11, initial: 8 } as const;

/** Apartman: istenen kat sayısı arttıkça bina yükselir. */
function Building({ floors }: { readonly floors: number | null }) {
  const shown = Math.min(FLOORS.max, Math.max(FLOORS.min, floors ?? FLOORS.initial));
  return (
    <>
      <Sky id="building" />
      <Sun x={170} y={76} r={32} />
      <Cloud x={300} y={48} s={1.2} />
      <Cloud x={930} y={60} s={1} />
      {(
        [
          [40, 178, 150, 4],
          [214, 132, 168, 5],
          [820, 146, 158, 5],
          [1004, 104, 160, 6],
        ] as const
      ).map(([x, y, w, rows], i) => (
        <g key={x}>
          <rect x={x} y={y} width={w} height={HEIGHT - y} fill={c(i % 2 ? 'tower' : 'tower-far')} />
          <Windows
            x={x + 16}
            y={y + 18}
            rows={rows}
            columns={4}
            w={18}
            h={20}
            gapX={14}
            gapY={16}
          />
        </g>
      ))}
      <g
        className="scene-rise"
        style={{ transform: `translateY(${(FLOORS.max - shown) * FLOOR}px)` }}
      >
        <path d="M452 38h296v422H452z" fill={c('facade')} />
        <path d="M560 38h80v422h-80z" fill={c('accent')} />
        <path d="M440 28h320v12H440zM560 4h80v24h-80z" fill={c('ink')} />
        <path d="M664 4v24" stroke={c('ink')} strokeWidth={3} />
        {range(16).map((row) => {
          const y = 50 + row * FLOOR;
          return (
            <g key={row}>
              {[466, 512, 652, 698].map((x, column) => (
                <rect
                  key={x}
                  x={x}
                  y={y}
                  width={36}
                  height={14}
                  rx={1.5}
                  fill={c(lit(row, column) ? 'window-lit' : 'window')}
                />
              ))}
              <rect x={586} y={y} width={28} height={14} rx={1.5} fill={c('window-lit')} />
              <path
                d={`M460 ${y + 15}h94v3h-94zM646 ${y + 15}h94v3h-94z`}
                fill={c('ink')}
                opacity={0.55}
              />
            </g>
          );
        })}
      </g>
      <Tree x={418} y={322} s={1.7} />
      <Tree x={790} y={330} s={1.9} />
      <rect y={318} width={WIDTH} height={142} fill={c('grass')} />
    </>
  );
}

/** Tatil köyü: koy, kum, bungalovlar, palmiyeler, yelkenli. */
function Timeshare() {
  return (
    <>
      <Sky id="timeshare" />
      <Sun x={600} y={92} r={38} />
      <Cloud x={210} y={42} s={1.1} />
      <Cloud x={850} y={58} s={0.9} />
      <path d="M0 176c80-34 170-40 250-14 40 12 70 20 110 22v40H0z" fill={c('hill')} />
      <rect y={184} width={WIDTH} height={140} fill={c('sea')} />
      <g className="scene-shimmer" fill={c('snow')} opacity={0.5}>
        {range(16).map((i) => (
          <rect
            key={i}
            x={(i * 173) % 1120}
            y={196 + ((i * 29) % 62)}
            width={40 + ((i * 17) % 44)}
            height={2.5}
            rx={1}
          />
        ))}
      </g>
      <g className="scene-sail">
        <path d="M716 184l0-92 48 80zM708 184V108l-32 64z" fill={c('snow')} />
        <path d="M662 188h116l-16 18h-84z" fill={c('accent')} />
      </g>
      <path d="M0 270c260-44 560-20 760-6s320 4 440-22v218H0z" fill={c('sand')} />
      {(
        [
          [120, 264, 1],
          [330, 256, 0.82],
          [936, 252, 1],
        ] as const
      ).map(([x, y, s]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
          <path d="M-62-76H62V0H-62z" fill={c('facade')} />
          <path d="M-86-72L0-136 86-72z" fill={c('trunk')} />
          <path d="M-86-72L0-136l0 64z" fill={c('ink')} opacity={0.15} />
          <path d="M-16-50h32V0h-32z" fill={c('accent')} />
          <path d="M-50-52h24v24h-24zM26-52h24v24H26z" fill={c('window-lit')} />
        </g>
      ))}
      <Palm x={226} y={276} s={1.05} />
      <Palm x={1080} y={280} s={1.3} flip />
      <Palm x={820} y={270} s={0.8} />
      <g transform="translate(560 268)">
        <path d="M-3-74h6V6h-6z" fill={c('ink')} />
        <path d="M-60-64C-50-96-26-108 0-108s50 12 60 44z" fill={c('accent')} />
        <path d="M-20-64c2-26 8-40 20-44 12 4 18 18 20 44z" fill={c('snow')} />
      </g>
    </>
  );
}

/** Havuzlu otel: cephe, havuz, şemsiyeler ve şezlonglar. */
function Tourism() {
  return (
    <>
      <Sky id="tourism" />
      <Sun x={1086} y={62} r={30} />
      <Cloud x={70} y={48} s={1.1} />
      <path d="M210 62h780v200H210z" fill={c('facade')} />
      <path d="M190 48h820v16H190z" fill={c('ink')} />
      <path d="M520 20h160v242H520z" fill={c('accent')} />
      <g fill={c('snow')}>
        {range(5).map((i) => (
          <path
            key={i}
            transform={`translate(${556 + i * 22} 42)`}
            d="M0-9l2.6 5.6 6.1.7-4.5 4.2 1.2 6L0 3.6l-5.4 2.9 1.2-6-4.5-4.2 6.1-.7z"
          />
        ))}
      </g>
      <Windows x={232} y={82} rows={4} columns={6} w={28} h={22} gapX={18} gapY={18} />
      <Windows x={704} y={82} rows={4} columns={6} w={28} h={22} gapX={18} gapY={18} />
      <Windows x={542} y={76} rows={4} columns={3} w={28} h={24} gapX={16} gapY={18} />
      <Palm x={118} y={268} s={1.25} />
      <Palm x={1092} y={270} s={1.15} flip />
      <Palm x={1010} y={262} s={0.85} />
      <rect y={258} width={WIDTH} height={202} fill={c('sand')} />
      <path d="M150 286h900l110 174H40z" fill={c('snow')} />
      <path d="M170 296h860l104 164H66z" fill={c('pool')} />
      <g className="scene-shimmer" fill="none" stroke={c('snow')} strokeWidth={3} opacity={0.55}>
        {range(7).map((i) => (
          <path key={i} d={`M${200 + i * 118} ${314 + (i % 3) * 14}q14-8 28 0t28 0`} />
        ))}
      </g>
      {[250, 420, 780, 950].map((x, i) => (
        <g key={x} transform={`translate(${x} 282)`}>
          <path d="M-2.5-74h5V0h-5z" fill={c('ink')} />
          <path d="M-52-62c8-26 28-38 52-38s44 12 52 38z" fill={c(i % 2 ? 'accent' : 'cloth')} />
          <path d="M26-6l44-4 18-16 5 5-18 20v7h-5V1L38 4v5h-5V4z" fill={c('snow')} />
        </g>
      ))}
    </>
  );
}

/** Çizimin altındaki zemin: panel uzadıkça (telefonda form alt alta dizilir) sahne aynı renkte sürer. */
const GROUND: Readonly<Record<PropertyTabId, string>> = {
  housing: c('floor'),
  commercial: c('floor'),
  land: c('field'),
  building: c('grass'),
  timeshare: c('sand'),
  tourism: c('sand'),
};

const SCENES: Readonly<Record<PropertyTabId, (floors: number | null) => ReactNode>> = {
  housing: () => <Housing />,
  commercial: () => <Commercial />,
  land: () => <Land />,
  building: (floors) => <Building floors={floors} />,
  timeshare: () => <Timeshare />,
  tourism: () => <Tourism />,
};

export function PropertyScene({
  scene,
  floors = null,
}: {
  readonly scene: PropertyTabId;
  /** Aranan en az kat sayısı; yalnızca bina sahnesinde. */
  readonly floors?: number | null;
}) {
  return (
    <div className="absolute inset-0" style={{ backgroundColor: GROUND[scene] }}>
      {/* Yükseklik, asıl çizim (koltuk, bina, sahil) sekmelerin üstünde kalacak kadardır. */}
      <svg
        aria-hidden
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="xMidYMin slice"
        className="absolute inset-x-0 top-0 h-80 w-full sm:h-[22.75rem]"
        data-testid={`scene-${scene}`}
      >
        {SCENES[scene](floors)}
      </svg>
    </div>
  );
}
