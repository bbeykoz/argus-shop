/**
 * Kategori ve dünya simgeleri (giydirme a): kategori ağacındaki `icon` adlarına karşılık gelen
 * çizgi simgeler. Bilinmeyen ad boş bir yuvarlak gösterir; dış simge kütüphanesi kullanılmaz.
 */
const PATHS: Record<string, readonly string[]> = {
  car: [
    'M3 13l2-5a2 2 0 0 1 1.9-1.4h10.2A2 2 0 0 1 19 8l2 5v4a1 1 0 0 1-1 1h-1.5a1 1 0 0 1-1-1v-1h-11v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
    'M3.5 13h17',
    'M7 15.5h.01',
    'M17 15.5h.01',
  ],
  home: ['M3 11l9-7 9 7', 'M5 9.5V20h14V9.5', 'M10 20v-6h4v6'],
  'shopping-bag': ['M5 8h14l-1.2 12H6.2z', 'M9 8V6a3 3 0 0 1 6 0v2'],
  shirt: ['M8 4L3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 0 1-8 0z'],
  wrench: ['M15 4a5 5 0 0 0-4.6 6.9L4 17.3 6.7 20l6.4-6.4A5 5 0 0 0 20 9l-3 1-2-2 1-3z'],
  truck: [
    'M3 6h11v10H3z',
    'M14 10h4l3 3v3h-7',
    'M5 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
    'M15 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
  ],
  tool: [
    'M9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0',
    'M12 3v3',
    'M12 18v3',
    'M3 12h3',
    'M18 12h3',
    'M5.6 5.6l2.1 2.1',
    'M16.3 16.3l2.1 2.1',
    'M5.6 18.4l2.1-2.1',
    'M16.3 7.7l2.1-2.1',
  ],
  paw: [
    'M5.4 9a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 0 0-3.2 0',
    'M8.9 5.8a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 0 0-3.2 0',
    'M11.9 5.8a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 0 0-3.2 0',
    'M15.4 9a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 0 0-3.2 0',
    'M12 12c-3 0-5 3-5 5 0 1.5 1.5 2 2.5 2s1.5-.5 2.5-.5 1.5.5 2.5.5 2.5-.5 2.5-2c0-2-2-5-5-5z',
  ],
  book: ['M5 5a2 2 0 0 1 2-2h12v16H7a2 2 0 0 0-2 2z', 'M5 21V5', 'M9 7h6'],
  briefcase: ['M3 8h18v11H3z', 'M9 8V5h6v3', 'M3 13h18'],
  gamepad: [
    'M6.5 8h11a4.5 4.5 0 0 1 4.3 5.8l-.9 3a2 2 0 0 1-3.3.8L15.5 16h-7l-2.1 1.6a2 2 0 0 1-3.3-.8l-.9-3A4.5 4.5 0 0 1 6.5 8z',
    'M8 10.5v3',
    'M6.5 12h3',
    'M15 11h.01',
    'M17 13h.01',
  ],
  sparkles: [
    'M11 4l1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8z',
    'M18.5 3v4',
    'M16.5 5h4',
    'M19 16.5v3',
    'M17.5 18h3',
  ],
  basket: ['M3 10h18l-2 10H5z', 'M8 10l3-6', 'M16 10l-3-6', 'M9.5 13.5v3', 'M14.5 13.5v3'],
  dress: ['M9 3v3l-2 4 2 1-3 9h12l-3-9 2-1-2-4V3', 'M9 6c1.5 2 4.5 2 6 0'],
  suit: ['M8 4L4 6v14h16V6l-4-2', 'M8 4l4 5 4-5', 'M12 9v11', 'M12 12h.01', 'M8 4h8'],
  stroller: [
    'M4 11h15a7.5 7.5 0 0 0-7.5-7.5V11',
    'M4 11a7 7 0 0 0 7 6h1a7 7 0 0 0 7-6',
    'M4 11L3 8',
    'M6.5 20a1.3 1.3 0 1 0 2.6 0 1.3 1.3 0 0 0-2.6 0',
    'M14 20a1.3 1.3 0 1 0 2.6 0 1.3 1.3 0 0 0-2.6 0',
  ],
  sofa: [
    'M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3',
    'M3 12a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v6H3z',
    'M6 18v2',
    'M18 18v2',
  ],
  heel: ['M4 6c3 5 7 8 16 9v3h-7l-5-5v6H6L4 11z'],
  monitor: ['M3 5h18v11H3z', 'M12 16v4', 'M8 20h8'],
  watch: [
    'M7 12a5 5 0 1 0 10 0 5 5 0 0 0-10 0',
    'M9 7.5L9.7 3h4.6l.7 4.5',
    'M9 16.5l.7 4.5h4.6l.7-4.5',
    'M12 9.8V12l1.5 1',
  ],
  ball: [
    'M3.5 12a8.5 8.5 0 1 0 17 0 8.5 8.5 0 0 0-17 0',
    'M12 8l3.8 2.8-1.5 4.400H9.7l-1.5-4.400z',
    'M12 8V3.5',
    'M15.8 10.8l4.400-1.3',
    'M14.3 15.200l2.6 3.8',
    'M9.7 15.200L7.100 19',
    'M8.200 10.8L3.8 9.5',
  ],
  arrow: ['M5 12h14', 'M13 6l6 6-6 6'],
  tag: ['M3 12V4h8l10 10-8 8z', 'M7.5 7.5h.01'],
  store: [
    'M4 9l1-5h14l1 5',
    'M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0',
    'M5 11v9h14v-9',
    'M10 20v-5h4v5',
  ],
};

const FALLBACK = ['M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0'];

export function Glyph({
  name,
  className,
  strokeWidth = 1.75,
}: {
  readonly name: string | null;
  readonly className?: string;
  readonly strokeWidth?: number;
}) {
  const paths = (name && PATHS[name]) || FALLBACK;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
