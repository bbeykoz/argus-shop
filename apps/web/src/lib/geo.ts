/** Haritadaki yaklaşık konum dairesi (GeoJSON halkası, [boylam, enlem]). */
export function circleRing(
  lat: number,
  lng: number,
  radiusMeters: number,
  points = 48,
): [number, number][] {
  const latDegrees = radiusMeters / 111_320;
  const lngDegrees = radiusMeters / (111_320 * Math.cos((lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i <= points; i += 1) {
    const angle = (i / points) * 2 * Math.PI;
    ring.push([lng + lngDegrees * Math.cos(angle), lat + latDegrees * Math.sin(angle)]);
  }
  return ring;
}

/** Zincirde (kökten yaprağa) koordinatı olan en alt birim; yoksa boş. */
export function deepestPoint(
  chain: readonly { readonly lat: number | null; readonly lng: number | null }[],
): { lat: number; lng: number } | null {
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    const place = chain[i]!;
    if (place.lat !== null && place.lng !== null) return { lat: place.lat, lng: place.lng };
  }
  return null;
}
