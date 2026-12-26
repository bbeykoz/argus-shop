/** Araç türünün yandan çizimi (kategori anahtarına göre); bilinmeyen türde otomobil. */
const BODY: Record<string, string> = {
  'vehicles.cars':
    'M10 64V58c0-9 5-13 14-15l28-5C66 24 82 18 104 18h22c21 0 35 9 48 20l32 6c12 2 18 7 18 16v4h-21a19 19 0 00-38 0H79a19 19 0 00-38 0z',
  'vehicles.suv':
    'M10 64V46c0-6 3-9 9-10l26-3 17-19c3-3 6-4 10-4h84c6 0 10 2 13 7l13 17c22 1 40 4 42 17v13h-21a19 19 0 00-38 0H79a19 19 0 00-38 0z',
  'vehicles.vans':
    'M10 64V16c0-6 3-9 9-9h124c9 0 15 3 20 9l19 23 32 7c7 2 10 6 10 12v6h-21a19 19 0 00-38 0H79a19 19 0 00-38 0z',
};
const GLASS: Record<string, string> = {
  'vehicles.cars': 'M64 38c10-8 21-12 36-12v12zM107 26h19c14 0 25 5 35 12h-54z',
  'vehicles.suv': 'M60 33l12-14h30v14zM109 19h44c3 0 5 1 7 3l9 11h-60z',
  'vehicles.vans': 'M126 16h16c6 0 9 2 12 5l14 18h-42z',
};

export function VehicleOutline({
  vehicle,
  className,
}: {
  readonly vehicle: string;
  readonly className?: string;
}) {
  if (vehicle === 'vehicles.motorcycles') {
    return (
      <svg
        aria-hidden
        viewBox="0 0 234 90"
        className={className}
        fill="none"
        stroke="currentColor"
        strokeWidth={6}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx={52} cy={64} r={20} />
        <circle cx={184} cy={64} r={20} />
        <path d="M52 64l34-26h52l12 26H92zM86 38L70 28H46M138 38l14-14 32 40M152 24l-12-12h-14" />
      </svg>
    );
  }
  const shape = BODY[vehicle] ? vehicle : 'vehicles.cars';
  return (
    <svg aria-hidden viewBox="0 0 234 90" className={className} fill="currentColor">
      <path d={BODY[shape]} />
      <path d={GLASS[shape]} className="fill-card-solid" />
      <circle cx={60} cy={66} r={14} />
      <circle cx={184} cy={66} r={14} />
      {vehicle === 'vehicles.electric' ? (
        <path d="M122 42l-14 16h10l-4 14 16-18h-11z" className="fill-trust" />
      ) : null}
    </svg>
  );
}
