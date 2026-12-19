import * as Location from 'expo-location';
import { roundCoordinate, type Coordinates } from './search';

/** Konum isteğinin sonucu. `denied` ise `canAskAgain` false olunca yalnızca ayarlardan açılır. */
export type LocationResult =
  | { readonly status: 'ok'; readonly coords: Coordinates }
  | { readonly status: 'denied'; readonly canAskAgain: boolean }
  | { readonly status: 'unavailable' };

/** Son bilinen konum bu kadar eskiyse yenisi istenir. */
const LAST_KNOWN_MAX_AGE_MS = 10 * 60 * 1000;

const rounded = (position: Location.LocationObject): Coordinates => ({
  lat: roundCoordinate(position.coords.latitude),
  lng: roundCoordinate(position.coords.longitude),
});

/**
 * Yakındakiler için cihaz konumu (ADR-0069). Yalnızca kullanıcı dokununca çağrılır: izin o an
 * istenir, yalnızca uygulama açıkken ve düşük doğrulukla. Konum ~1 km'ye yuvarlanır, hiçbir
 * yerde saklanmaz; yalnızca arama sorgusunda gider.
 */
export async function requestLocation(): Promise<LocationResult> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== Location.PermissionStatus.GRANTED) {
      return { status: 'denied', canAskAgain: permission.canAskAgain };
    }
    if (!(await Location.hasServicesEnabledAsync())) return { status: 'unavailable' };
    const last = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS });
    if (last) return { status: 'ok', coords: rounded(last) };
    const current = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Low,
    });
    return { status: 'ok', coords: rounded(current) };
  } catch {
    return { status: 'unavailable' };
  }
}
