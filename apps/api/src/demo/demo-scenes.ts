/**
 * Örnek ilanların görselleri (ADR-0109): kendi çizimlerimiz, 160×120 birimlik SVG. Hazır fotoğraf
 * ve marka görseli kullanılmaz. Sunucu imajında yazı tipi olmadığı için çizimlerde metin yok.
 */
export interface Palette {
  /** Nesnenin ana rengi, gölgesi ve açığı. */
  readonly main: string;
  readonly dark: string;
  readonly light: string;
  /** Arka planın iki ucu. */
  readonly from: string;
  readonly to: string;
}

const palette = (main: string, dark: string, light: string, from: string, to: string): Palette => ({
  main,
  dark,
  light,
  from,
  to,
});

/** Anahtarlar katalogdaki `color` seçenekleridir: ilanın rengi görselle aynı olur. */
export const PALETTES = {
  black: palette('#2b2f38', '#14161b', '#5a606d', '#dfe3ea', '#b9c0cc'),
  white: palette('#f4f5f7', '#c3c8d1', '#ffffff', '#8fa6c4', '#5f7795'),
  gray: palette('#8b929f', '#5d6370', '#b9bfca', '#f1ede6', '#d6cfc3'),
  silver: palette('#c2c8d2', '#8d94a1', '#e6e9ee', '#4d5a70', '#323c4d'),
  red: palette('#d23b3b', '#8f2020', '#f07a70', '#f4e9e2', '#dcc8ba'),
  blue: palette('#2f6fd0', '#1b4486', '#7fabf0', '#eef1f5', '#c9d3e1'),
  green: palette('#2f9462', '#1a5c3b', '#7ccaa0', '#f3f1e7', '#d8d5bf'),
  yellow: palette('#efb52c', '#ab7a10', '#fbdc83', '#e6edf3', '#bccbd9'),
  brown: palette('#8a5a3a', '#573420', '#bf8f6b', '#f2ece3', '#d9cbb7'),
} as const satisfies Record<string, Palette>;
export type PaletteKey = keyof typeof PALETTES;
export const PALETTE_KEYS = Object.keys(PALETTES) as PaletteKey[];

type Draw = (p: Palette) => string;

const INK = '#1c2027';
const GLASS = '#a9cbe6';
const rect = (x: number, y: number, w: number, h: number, fill: string, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const circle = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
const line = (d: string, stroke: string, width: number) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const wheel = (x: number, y: number, r: number) =>
  circle(x, y, r, INK) + circle(x, y, r * 0.58, '#c9ced6') + circle(x, y, r * 0.2, INK);
const each = (count: number, draw: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join('');

/** Bina cephesi: `cols` × `rows` pencere. */
const windows = (x: number, y: number, cols: number, rows: number, w: number, h: number) =>
  each(rows, (r) =>
    each(cols, (c) =>
      rect(x + c * w * 1.7, y + r * h * 1.7, w, h, (r + c) % 4 ? GLASS : '#ffe39a', 0.6),
    ),
  );

const SCENE_DRAWINGS = {
  car: (p) =>
    path(
      'M22,78 Q22,64 36,62 L50,60 Q60,44 76,44 L98,44 Q110,44 120,60 L132,63 Q140,65 140,78 L140,84 L22,84 Z',
      p.main,
    ) +
    path('M22,76 L140,76 L140,84 L22,84 Z', p.dark) +
    path('M57,60 Q65,49 76,49 L84,49 L84,60 Z', GLASS) +
    path('M88,49 L98,49 Q106,49 113,60 L88,60 Z', GLASS) +
    path('M36,62 L50,60 L120,60 L132,63 L132,65 L36,65 Z', p.light) +
    rect(24, 69, 8, 4, '#ffe9a8', 2) +
    rect(132, 69, 7, 4, '#e0503f', 2) +
    rect(90, 67, 8, 2, p.dark, 1) +
    wheel(47, 84, 11) +
    wheel(115, 84, 11),
  suv: (p) =>
    path(
      'M20,56 L42,53 L54,36 Q56,34 60,34 L122,34 Q128,34 131,40 L137,56 L139,82 L20,82 Z',
      p.main,
    ) +
    path('M20,72 L139,72 L139,82 L20,82 Z', p.dark) +
    path('M49,53 L59,39 L78,39 L78,53 Z', GLASS) +
    rect(82, 39, 20, 14, GLASS) +
    path('M106,39 L122,39 L128,53 L106,53 Z', GLASS) +
    rect(58, 30, 62, 3, p.dark, 1.5) +
    rect(21, 60, 8, 5, '#ffe9a8', 2) +
    rect(133, 58, 5, 9, '#e0503f', 1.5) +
    wheel(46, 83, 12.5) +
    wheel(114, 83, 12.5),
  van: (p) =>
    path('M18,60 L34,38 Q37,34 43,34 L136,34 Q142,34 142,40 L142,82 L18,82 Z', p.main) +
    path('M18,73 L142,73 L142,82 L18,82 Z', p.dark) +
    path('M28,56 L39,40 L56,40 L56,56 Z', GLASS) +
    line('M62,38 L62,72 M102,38 L102,72', p.dark, 1) +
    rect(66, 54, 7, 2, p.dark, 1) +
    rect(19, 63, 8, 5, '#ffe9a8', 2) +
    wheel(44, 83, 11) +
    wheel(118, 83, 11),
  truck: (p) =>
    rect(58, 28, 84, 48, p.light, 2) +
    each(6, (i) => rect(66 + i * 13, 32, 2, 40, p.main)) +
    path('M18,76 L18,58 L28,42 L54,42 L54,76 Z', p.main) +
    path('M24,58 L31,46 L46,46 L46,58 Z', GLASS) +
    rect(16, 76, 126, 7, INK, 2) +
    wheel(34, 85, 10) +
    wheel(100, 85, 10) +
    wheel(124, 85, 10),
  motorcycle: (p) =>
    line('M46,80 L62,54 L98,58 L116,80 M62,54 L54,40 L46,42', INK, 4) +
    path('M58,54 Q70,40 88,48 L112,46 Q118,48 112,54 L94,58 L74,60 Z', p.main) +
    path('M70,60 L94,60 L98,76 L74,76 Z', p.dark) +
    line('M96,76 L126,72', '#aab1bc', 4) +
    circle(50, 48, 5, '#ffe9a8') +
    wheel(42, 80, 16) +
    wheel(118, 80, 16),
  boat: (p) =>
    path('M0,88 Q20,82 40,88 T80,88 T120,88 T160,88 L160,120 L0,120 Z', '#4f93bf') +
    path('M22,70 L140,66 Q132,90 112,92 L44,92 Q28,88 22,70 Z', p.main) +
    path('M22,70 L140,66 L138,72 L24,76 Z', p.light) +
    path('M54,68 L64,48 L104,48 L116,66 Z', '#eef1f5') +
    path('M62,64 L69,53 L100,53 L108,64 Z', GLASS) +
    line('M82,48 L82,28', '#c9ced6', 2) +
    path('M83,29 L98,34 L83,39 Z', p.dark),
  plane: (p) =>
    path(
      'M18,62 Q24,52 44,52 L118,52 L132,34 L140,34 L136,58 Q134,68 118,70 L40,70 Q20,70 18,62 Z',
      p.main,
    ) +
    path('M64,62 L104,62 L78,92 L66,92 Z', p.dark) +
    path('M28,55 L42,55 L42,61 L22,61 Z', GLASS) +
    each(6, (i) => circle(54 + i * 10, 58, 2.4, GLASS)) +
    line('M16,48 L16,76', INK, 3),
  caravan: (p) =>
    rect(26, 36, 96, 44, '#f2f3f5', 12) +
    rect(26, 60, 96, 8, p.main) +
    rect(38, 44, 24, 13, GLASS, 3) +
    rect(84, 44, 16, 36, p.dark, 3) +
    rect(87, 47, 10, 11, GLASS, 2) +
    line('M122,76 L144,76', INK, 3) +
    wheel(62, 82, 9),
  digger: (p) =>
    rect(32, 78, 62, 12, INK, 6) +
    each(5, (i) => circle(39 + i * 12, 84, 3.4, '#8b929f')) +
    rect(38, 58, 48, 19, p.main, 3) +
    path('M58,58 L58,36 L78,36 L84,58 Z', p.light) +
    path('M62,54 L62,40 L75,40 L79,54 Z', GLASS) +
    line('M84,60 L112,32 L132,58', p.main, 7) +
    path('M124,56 L142,60 L136,76 L122,72 Z', p.dark),
  house: (p) =>
    rect(0, 88, 160, 32, '#8fbf86') +
    rect(46, 56, 70, 36, '#f7f0e4') +
    path('M38,58 L81,28 L124,58 Z', p.main) +
    rect(74, 68, 14, 24, p.dark, 1) +
    rect(54, 66, 13, 12, GLASS, 1) +
    rect(95, 66, 13, 12, GLASS, 1) +
    rect(100, 34, 7, 14, p.dark) +
    circle(28, 74, 12, '#4f9a5b') +
    rect(26.5, 80, 3, 14, '#7a5236') +
    circle(136, 78, 9, '#5dab69') +
    rect(135, 84, 2.5, 10, '#7a5236'),
  apartment: (p) =>
    rect(0, 94, 160, 26, '#9aa3b0') +
    rect(34, 36, 40, 60, p.light, 1) +
    rect(66, 22, 56, 74, p.main, 1) +
    windows(39, 42, 3, 6, 7, 5) +
    windows(72, 29, 5, 7, 6, 5) +
    rect(88, 84, 12, 12, p.dark, 1) +
    circle(22, 86, 9, '#4f9a5b') +
    circle(136, 88, 8, '#5dab69'),
  office: (p) =>
    rect(0, 94, 160, 26, '#9aa3b0') +
    rect(48, 18, 64, 78, p.dark, 2) +
    each(9, (i) => rect(52, 23 + i * 7.4, 56, 5, i % 3 === 1 ? p.light : GLASS, 0.5)) +
    rect(72, 86, 16, 10, '#f4f5f7'),
  shop: (p) =>
    rect(0, 94, 160, 26, '#9aa3b0') +
    rect(36, 40, 88, 56, '#f7f0e4', 1) +
    rect(44, 62, 46, 26, GLASS, 1) +
    rect(97, 60, 18, 36, p.dark, 1) +
    each(8, (i) =>
      path(`M${34 + i * 11.5},42 h11.5 v10 a5.75,5.75 0 0 1 -11.5,0 Z`, i % 2 ? '#ffffff' : p.main),
    ) +
    rect(34, 36, 92, 7, p.dark, 1),
  land: (p) =>
    path('M0,70 Q40,50 80,64 T160,56 L160,120 L0,120 Z', '#9ccb84') +
    path('M0,86 Q50,70 100,84 T160,80 L160,120 L0,120 Z', '#7bb466') +
    path('M44,104 L62,80 L124,82 L132,106 Z', '#d9c38a') +
    line('M44,104 L62,80 L124,82 L132,106 Z', p.main, 2) +
    circle(128, 28, 9, '#ffd76b') +
    rect(84, 66, 3, 22, p.dark) +
    rect(74, 60, 24, 14, p.main, 2),
  hotel: (p) =>
    rect(0, 90, 160, 30, '#e6d3a3') +
    path('M0,104 Q40,98 80,104 T160,104 L160,120 L0,120 Z', '#5aa7cf') +
    rect(30, 40, 78, 52, '#ffffff', 2) +
    rect(30, 40, 78, 7, p.main, 2) +
    windows(37, 53, 6, 3, 7, 7) +
    line('M130,92 Q128,70 134,54', '#7a5236', 3) +
    each(
      5,
      (i) =>
        `<ellipse cx="134" cy="48" rx="4" ry="15" fill="#4f9a5b" transform="rotate(${-100 + i * 50} 134 54)"/>`,
    ),
  phone: (p) =>
    rect(84, 24, 36, 72, p.main, 7) +
    rect(88, 29, 14, 24, p.dark, 5) +
    circle(95, 35, 4, '#8fa6c4') +
    circle(95, 46, 4, '#8fa6c4') +
    rect(46, 24, 36, 72, INK, 7) +
    rect(48.5, 27, 31, 66, '#6f8fe0', 5) +
    circle(56, 80, 14, '#f0a46c') +
    rect(57, 29.5, 14, 3, INK, 1.5),
  laptop: (p) =>
    rect(42, 30, 76, 50, INK, 4) +
    rect(45, 33, 70, 43, '#5c7bd0', 2) +
    path('M45,76 L72,50 L88,64 L102,46 L115,60 L115,76 Z', '#f0a46c') +
    path('M30,82 L130,82 L138,92 L22,92 Z', p.main) +
    rect(22, 91, 116, 4, p.dark, 2) +
    rect(70, 85, 20, 4, p.dark, 1),
  tv: (p) =>
    rect(26, 24, 108, 62, INK, 3) +
    rect(29, 27, 102, 55, '#2f5fae') +
    path('M29,82 L60,52 L82,70 L104,44 L131,68 L131,82 Z', '#f0a46c') +
    circle(108, 38, 6, '#ffe39a') +
    rect(18, 92, 124, 12, p.main, 2) +
    rect(56, 86, 6, 6, INK) +
    rect(98, 86, 6, 6, INK),
  headphones: (p) =>
    line('M50,74 Q46,28 80,28 Q114,28 110,74', p.main, 7) +
    rect(40, 62, 18, 32, p.dark, 8) +
    rect(102, 62, 18, 32, p.dark, 8) +
    rect(54, 66, 7, 24, p.light, 3) +
    rect(99, 66, 7, 24, p.light, 3),
  camera: (p) =>
    rect(34, 42, 92, 52, p.main, 7) +
    path('M60,42 L66,32 L94,32 L100,42 Z', p.dark) +
    rect(34, 54, 92, 10, p.dark) +
    circle(80, 68, 21, INK) +
    circle(80, 68, 15, '#33507e') +
    circle(75, 63, 5, '#a9cbe6') +
    circle(114, 49, 3, '#e0503f'),
  gamepad: (p) =>
    path(
      'M46,46 Q60,42 80,44 Q100,42 114,46 Q128,52 132,82 Q132,94 122,92 Q112,88 104,78 L56,78 Q48,88 38,92 Q28,94 28,82 Q32,52 46,46 Z',
      p.main,
    ) +
    rect(46, 57, 18, 6, p.dark, 1.5) +
    rect(52, 51, 6, 18, p.dark, 1.5) +
    circle(108, 53, 3.4, '#5bbf7a') +
    circle(108, 67, 3.4, '#e0503f') +
    circle(101, 60, 3.4, '#4f8fe0') +
    circle(115, 60, 3.4, '#ffd76b') +
    circle(70, 72, 6, p.light) +
    circle(92, 72, 6, p.light),
  appliance: (p) =>
    rect(50, 22, 60, 76, p.main, 4) +
    rect(50, 22, 60, 13, p.dark, 4) +
    circle(60, 28, 3, p.light) +
    rect(84, 26, 18, 5, GLASS, 1) +
    circle(80, 66, 22, p.dark) +
    circle(80, 66, 17, GLASS) +
    path('M64,68 Q72,60 80,68 T96,68 Q94,83 80,83 Q66,83 64,68 Z', '#5d93cf'),
  sofa: (p) =>
    rect(34, 44, 92, 34, p.main, 9) +
    rect(26, 56, 18, 34, p.dark, 7) +
    rect(116, 56, 18, 34, p.dark, 7) +
    rect(42, 66, 37, 18, p.light, 4) +
    rect(81, 66, 37, 18, p.light, 4) +
    rect(40, 88, 5, 9, '#7a5236') +
    rect(115, 88, 5, 9, '#7a5236') +
    rect(50, 52, 16, 16, '#f0a46c', 3),
  lamp: (p) =>
    path('M62,26 L98,26 L112,58 L48,58 Z', p.main) +
    path('M52,58 L108,58 L130,96 L30,96 Z', '#fff3c4') +
    rect(78, 58, 4, 34, p.dark) +
    rect(62, 92, 36, 5, p.dark, 2.5),
  kitchen: (p) =>
    rect(44, 56, 60, 36, p.main, 6) +
    rect(40, 50, 68, 7, p.dark, 3) +
    rect(68, 43, 12, 7, INK, 3) +
    rect(104, 62, 28, 6, INK, 3) +
    rect(48, 62, 5, 24, p.light, 2) +
    line('M60,36 Q56,30 60,24 M76,36 Q72,30 76,24', '#ffffff', 2.5),
  bed: (p) =>
    rect(28, 36, 104, 34, p.dark, 5) +
    rect(24, 60, 112, 30, '#f7f3ec', 4) +
    rect(24, 70, 112, 22, p.main, 4) +
    rect(36, 50, 38, 16, '#ffffff', 5) +
    rect(86, 50, 38, 16, '#ffffff', 5) +
    rect(28, 92, 6, 8, '#7a5236') +
    rect(126, 92, 6, 8, '#7a5236'),
  tshirt: (p) =>
    path(
      'M58,30 Q80,42 102,30 L128,44 L118,62 L108,57 L108,96 L52,96 L52,57 L42,62 L32,44 Z',
      p.main,
    ) +
    path('M58,30 Q80,42 102,30 L98,28 Q80,37 62,28 Z', p.dark) +
    rect(52, 91, 56, 5, p.dark),
  dress: (p) =>
    path('M66,24 L72,24 Q80,34 88,24 L94,24 L96,50 L118,98 L42,98 L64,50 Z', p.main) +
    rect(64, 48, 32, 5, p.dark) +
    path('M70,53 L62,98 L74,98 L78,53 Z M88,53 L98,98 L108,98 L92,53 Z', p.light),
  trousers: (p) =>
    path('M56,24 L104,24 L112,98 L88,98 L80,48 L72,98 L48,98 Z', p.main) +
    rect(56, 24, 48, 7, p.dark) +
    line('M62,31 Q62,40 57,42 M98,31 Q98,40 103,42', p.light, 1.5) +
    rect(48, 93, 25, 5, p.light) +
    rect(87, 93, 25, 5, p.light),
  jacket: (p) =>
    path(
      'M58,28 L102,28 L126,42 L128,88 L114,88 L110,56 L110,98 L50,98 L50,56 L46,88 L32,88 L34,42 Z',
      p.main,
    ) +
    path('M58,28 L80,54 L102,28 L94,25 L66,25 Z', p.dark) +
    line('M80,54 L80,98', p.dark, 2) +
    rect(57, 74, 15, 3, p.dark, 1) +
    rect(88, 74, 15, 3, p.dark, 1),
  shoe: (p) =>
    path('M30,56 Q40,60 52,52 L68,44 Q78,62 104,66 Q130,68 132,84 L30,84 Z', p.main) +
    path('M28,84 L134,84 Q134,94 126,94 L34,94 Q28,94 28,84 Z', '#ffffff') +
    path('M42,84 Q60,62 84,64 L92,72 Q68,72 56,84 Z', p.light) +
    line('M66,54 L76,50 M71,60 L82,56 M78,66 L88,61', '#ffffff', 2.5),
  bag: (p) =>
    line('M60,54 Q60,26 80,26 Q100,26 100,54', p.dark, 5) +
    path('M42,50 L118,50 L126,98 L34,98 Z', p.main) +
    path('M42,50 L118,50 L120,62 L40,62 Z', p.dark) +
    rect(74, 57, 12, 11, '#e8c56a', 2),
  watch: (p) =>
    rect(68, 16, 24, 30, p.main, 4) +
    rect(68, 76, 24, 30, p.main, 4) +
    circle(80, 61, 25, '#c9ced6') +
    circle(80, 61, 20, '#ffffff') +
    line('M80,61 L80,48 M80,61 L90,66', INK, 2.5) +
    rect(104, 58, 5, 6, '#8b929f', 1),
  bottle: (p) =>
    rect(56, 46, 28, 52, p.main, 6) +
    rect(63, 32, 14, 14, p.dark, 2) +
    rect(60, 60, 20, 22, '#ffffff', 2) +
    line('M64,67 L76,67 M64,73 L72,73', p.dark, 2) +
    rect(92, 62, 24, 36, p.light, 5) +
    rect(92, 54, 24, 10, p.dark, 3),
  grocery: (p) =>
    path('M44,50 L116,50 L110,100 L50,100 Z', '#cfa878') +
    path('M44,50 L116,50 L115,58 L45,58 Z', '#b48c5c') +
    circle(62, 42, 11, '#e0503f') +
    circle(82, 38, 12, p.main) +
    rect(94, 22, 11, 30, '#f4f5f7', 3) +
    path('M70,50 Q66,30 54,24 Q72,26 76,50 Z', '#5dab69') +
    circle(80, 78, 11, p.light),
  epin: (p) =>
    `<g transform="rotate(-8 80 60)">${rect(36, 34, 88, 54, p.dark, 7)}</g>` +
    rect(34, 34, 92, 56, p.main, 7) +
    circle(56, 56, 12, p.light) +
    path('M56,47 L59,54 L66,54 L60,58 L62,65 L56,61 L50,65 L52,58 L46,54 L53,54 Z', '#ffffff') +
    rect(78, 48, 36, 5, p.light, 2.5) +
    rect(78, 58, 24, 5, p.light, 2.5) +
    each(4, (i) => rect(46 + i * 18, 75, 14, 6, '#ffffff', 2)),
  coins: (p) =>
    each(4, (i) => rect(38, 82 - i * 9, 34, 8, i % 2 ? '#efb52c' : '#d39613', 4)) +
    each(6, (i) => rect(76, 82 - i * 9, 34, 8, i % 2 ? '#efb52c' : '#d39613', 4)) +
    circle(118, 78, 15, '#efb52c') +
    circle(118, 78, 10, '#fbdc83') +
    path('M118,71 L123,78 L118,85 L113,78 Z', p.main),
  avatar: (p) =>
    rect(40, 26, 80, 72, p.dark, 8) +
    circle(80, 54, 15, '#f1c9a5') +
    path('M52,92 Q54,72 80,72 Q106,72 108,92 Z', p.main) +
    path('M64,52 Q64,36 80,36 Q96,36 96,52 Q88,45 80,46 Q72,45 64,52 Z', INK) +
    circle(112, 34, 10, '#5bbf7a') +
    line('M107,34 L111,38 L117,30', '#ffffff', 2.5),
  sword: (p) =>
    `<g transform="rotate(45 80 60)">${path('M76,12 L80,4 L84,12 L84,72 L76,72 Z', '#dfe5ee')}${rect(79, 12, 2, 60, '#aab4c4')}${rect(62, 72, 36, 6, '#efb52c', 3)}${rect(76, 78, 8, 20, p.main, 3)}${circle(80, 102, 5, '#efb52c')}</g>` +
    circle(40, 34, 3, '#ffffff') +
    circle(122, 88, 3, '#ffffff'),
  code: (p) =>
    rect(30, 28, 100, 66, INK, 6) +
    rect(30, 28, 100, 11, p.main, 6) +
    circle(38, 33.5, 2.2, '#ffffff') +
    circle(45, 33.5, 2.2, '#ffffff') +
    line('M50,56 L40,64 L50,72 M110,56 L120,64 L110,72', p.light, 4) +
    line('M86,52 L74,78', '#efb52c', 4),
  social: (p) =>
    path(
      'M34,34 h64 a8,8 0 0 1 8,8 v26 a8,8 0 0 1 -8,8 h-38 l-14,14 v-14 h-12 a8,8 0 0 1 -8,-8 v-26 a8,8 0 0 1 8,-8 Z',
      p.main,
    ) +
    path('M66,68 L52,55 A8,8 0 0 1 66,47 A8,8 0 0 1 80,55 Z', '#ffffff') +
    circle(118, 80, 17, p.dark) +
    line('M118,72 L118,88 M110,80 L126,80', '#ffffff', 4),
  book: (p) =>
    path('M80,40 Q60,28 32,34 L32,90 Q60,84 80,96 Z', '#ffffff') +
    path('M80,40 Q100,28 128,34 L128,90 Q100,84 80,96 Z', '#eef1f5') +
    line(
      'M42,48 Q58,45 70,51 M42,58 Q58,55 70,61 M42,68 Q58,65 70,71 M90,51 Q104,45 118,48 M90,61 Q104,55 118,58',
      p.main,
      2.5,
    ) +
    path(
      'M28,36 L32,34 L32,90 Q60,84 80,96 Q100,84 128,90 L128,34 L132,36 L132,96 Q100,90 80,101 Q60,90 28,96 Z',
      p.dark,
    ),
  ball: (p) =>
    circle(80, 62, 32, '#ffffff') +
    path('M80,48 L93,57 L88,72 L72,72 L67,57 Z', p.main) +
    path(
      'M80,30 L88,35 L80,42 L72,35 Z M111,54 L108,64 L101,58 L104,50 Z M49,54 L56,50 L59,58 L52,64 Z M97,89 L88,91 L91,81 L99,81 Z M63,89 L61,81 L69,81 L72,91 Z',
      p.dark,
    ),
  bicycle: (p) =>
    line(
      'M46,80 L62,50 L96,50 L114,80 M62,50 L78,80 L96,50 M46,80 L78,80 M58,42 L66,42 M62,50 L60,42 M96,50 L94,40 L104,40',
      p.main,
      4,
    ) +
    `<circle cx="46" cy="80" r="17" fill="none" stroke="${INK}" stroke-width="4"/><circle cx="114" cy="80" r="17" fill="none" stroke="${INK}" stroke-width="4"/>` +
    circle(78, 80, 5, p.dark),
  guitar: (p) =>
    `<g transform="rotate(35 80 60)">${rect(77, 4, 6, 60, '#7a5236')}${rect(74, 0, 12, 10, INK, 2)}${circle(80, 70, 16, p.main)}${circle(80, 92, 21, p.main)}${circle(80, 78, 7, INK)}${rect(72, 94, 16, 4, INK, 1)}${line('M79,6 L79,95 M81.5,6 L81.5,95', '#f4f5f7', 0.7)}</g>`,
  toy: (p) =>
    circle(60, 34, 10, p.main) +
    circle(100, 34, 10, p.main) +
    circle(80, 48, 24, p.main) +
    `<ellipse cx="80" cy="88" rx="26" ry="18" fill="${p.dark}"/>` +
    `<ellipse cx="80" cy="56" rx="11" ry="8" fill="${p.light}"/>` +
    circle(71, 44, 3, INK) +
    circle(89, 44, 3, INK) +
    circle(80, 52, 3.4, INK) +
    `<ellipse cx="80" cy="90" rx="14" ry="11" fill="${p.light}"/>`,
  stroller: (p) =>
    path('M46,56 A32,32 0 0 1 78,24 L78,56 Z', p.dark) +
    path('M44,56 L112,56 Q110,82 82,82 L70,82 Q48,80 44,56 Z', p.main) +
    line('M112,56 L126,38 L134,38 M62,82 L52,92 M92,82 L102,92', INK, 3) +
    wheel(50, 94, 8) +
    wheel(104, 94, 8),
  tools: (p) =>
    path('M40,50 L98,50 Q104,50 104,56 L104,64 L62,64 L62,92 L46,92 L42,64 Z', p.main) +
    rect(104, 54, 10, 7, INK) +
    rect(114, 56, 22, 3, '#aab1bc') +
    rect(48, 66, 6, 9, p.dark, 1) +
    rect(44, 92, 22, 8, INK, 2) +
    rect(66, 53, 24, 4, p.light, 2),
  gear: (p) =>
    each(
      8,
      (i) =>
        `<rect x="73" y="24" width="14" height="74" rx="3" fill="${p.main}" transform="rotate(${i * 22.5} 80 61)"/>`,
    ) +
    circle(80, 61, 28, p.main) +
    circle(80, 61, 20, p.dark) +
    circle(80, 61, 10, '#eef1f5'),
  paw: (p) =>
    `<ellipse cx="80" cy="78" rx="22" ry="18" fill="${p.main}"/><ellipse cx="50" cy="58" rx="9" ry="12" fill="${p.main}"/><ellipse cx="69" cy="42" rx="9" ry="13" fill="${p.main}"/><ellipse cx="92" cy="42" rx="9" ry="13" fill="${p.main}"/><ellipse cx="111" cy="58" rx="9" ry="12" fill="${p.main}"/><ellipse cx="80" cy="80" rx="13" ry="9" fill="${p.light}"/>`,
  briefcase: (p) =>
    line('M64,44 L64,34 L96,34 L96,44', p.dark, 5) +
    rect(32, 44, 96, 52, p.main, 6) +
    rect(32, 62, 96, 7, p.dark) +
    rect(73, 58, 14, 14, '#e8c56a', 2),
  plant: (p) =>
    path('M58,74 L102,74 L97,100 L63,100 Z', p.main) +
    rect(55, 70, 50, 7, p.dark, 2) +
    path('M80,70 Q52,64 46,32 Q74,36 80,70 Z', '#4f9a5b') +
    path('M80,70 Q108,62 116,28 Q86,34 80,70 Z', '#5dab69') +
    path('M80,70 Q68,42 80,18 Q92,42 80,70 Z', '#7bc487'),
} as const satisfies Record<string, Draw>;

export type SceneKey = keyof typeof SCENE_DRAWINGS;
export const SCENES = Object.keys(SCENE_DRAWINGS) as SceneKey[];

/** Aynı ürünün ikinci ve üçüncü fotoğrafı: aynalanmış ve yakın plan. */
const VIEWS = ['', 'translate(160 0) scale(-1 1)', 'translate(-32 -27) scale(1.4)'] as const;
export const VIEW_COUNT = VIEWS.length;

/** Çizimin tamamı: zemin, ışık, gölge ve nesne (1600×1200 olarak işlenir). */
export function sceneSvg(scene: SceneKey, color: PaletteKey, view = 0): string {
  const p = PALETTES[color];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200" viewBox="0 0 160 120"><defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.from}"/><stop offset="1" stop-color="${p.to}"/></linearGradient><radialGradient id="l" cx="0.35" cy="0.25" r="0.8"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="160" height="120" fill="url(#b)"/><rect width="160" height="120" fill="url(#l)"/><g transform="${VIEWS[view % VIEWS.length]}"><ellipse cx="80" cy="98" rx="62" ry="7" fill="#10141c" fill-opacity="0.16"/>${SCENE_DRAWINGS[scene](p)}</g></svg>`;
}
