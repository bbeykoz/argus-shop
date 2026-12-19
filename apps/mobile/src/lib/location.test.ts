import * as Location from 'expo-location';
import { requestLocation } from './location';

const permission = (status: string, canAskAgain = true) =>
  ({ status, canAskAgain }) as unknown as Location.LocationPermissionResponse;
const position = (latitude: number, longitude: number) =>
  ({ coords: { latitude, longitude } }) as Location.LocationObject;

describe('requestLocation', () => {
  beforeEach(() => jest.clearAllMocks());

  it('izin verilince konumu ~1 km yuvarlar', async () => {
    await expect(requestLocation()).resolves.toEqual({
      status: 'ok',
      coords: { lat: 40.99, lng: 29.03 },
    });
    expect(Location.getCurrentPositionAsync).toHaveBeenCalledWith({
      accuracy: Location.Accuracy.Low,
    });
  });

  it('yakın zamanda bilinen konum varsa onu kullanır', async () => {
    jest
      .mocked(Location.getLastKnownPositionAsync)
      .mockResolvedValueOnce(position(42.6977, 23.3219));
    await expect(requestLocation()).resolves.toEqual({
      status: 'ok',
      coords: { lat: 42.7, lng: 23.32 },
    });
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it('izin verilmezse tekrar sorulup sorulamayacağını bildirir', async () => {
    jest
      .mocked(Location.requestForegroundPermissionsAsync)
      .mockResolvedValueOnce(permission('denied', true))
      .mockResolvedValueOnce(permission('denied', false));
    await expect(requestLocation()).resolves.toEqual({ status: 'denied', canAskAgain: true });
    await expect(requestLocation()).resolves.toEqual({ status: 'denied', canAskAgain: false });
  });

  it('konum hizmeti kapalıysa veya hata olursa alınamadı der', async () => {
    jest.mocked(Location.hasServicesEnabledAsync).mockResolvedValueOnce(false);
    await expect(requestLocation()).resolves.toEqual({ status: 'unavailable' });
    jest.mocked(Location.getCurrentPositionAsync).mockRejectedValueOnce(new Error('timeout'));
    await expect(requestLocation()).resolves.toEqual({ status: 'unavailable' });
  });
});
