import '../i18n';

// SecureStore'un bellek içi karşılığı: her test dosyası temiz başlar.
const mockSecure = new Map<string, string>();

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
  getItemAsync: jest.fn((key: string) => Promise.resolve(mockSecure.get(key) ?? null)),
  setItemAsync: jest.fn((key: string, value: string) => {
    mockSecure.set(key, value);
    return Promise.resolve();
  }),
  deleteItemAsync: jest.fn((key: string) => {
    mockSecure.delete(key);
    return Promise.resolve();
  }),
}));

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn(() => Promise.resolve(true)),
  isEnrolledAsync: jest.fn(() => Promise.resolve(true)),
  authenticateAsync: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock('expo-web-browser', () => ({
  openBrowserAsync: jest.fn(() => Promise.resolve({ type: 'opened' })),
}));

beforeEach(() => {
  mockSecure.clear();
});

jest.mock('expo-crypto', () => ({ randomUUID: () => crypto.randomUUID() }));

// Konum: varsayılan izin verilir ve İstanbul'a yakın bir nokta döner; testler değiştirebilir.
jest.mock('expo-location', () => ({
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
  Accuracy: { Low: 2 },
  requestForegroundPermissionsAsync: jest.fn(() =>
    Promise.resolve({ status: 'granted', canAskAgain: true }),
  ),
  hasServicesEnabledAsync: jest.fn(() => Promise.resolve(true)),
  getLastKnownPositionAsync: jest.fn(() => Promise.resolve(null)),
  getCurrentPositionAsync: jest.fn(() =>
    Promise.resolve({ coords: { latitude: 40.98765, longitude: 29.02811 } }),
  ),
}));

// Fotoğraf: seçici tek fotoğraf döner; işleme JPEG'e çevirir; yükleme başarılı. Testler değiştirebilir.
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(() =>
    Promise.resolve({ granted: true, canAskAgain: true }),
  ),
  launchCameraAsync: jest.fn(() =>
    Promise.resolve({ canceled: false, assets: [{ uri: 'file:///camera/1.heic' }] }),
  ),
  launchImageLibraryAsync: jest.fn(() =>
    Promise.resolve({ canceled: false, assets: [{ uri: 'file:///library/1.heic' }] }),
  ),
}));

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
  ImageManipulator: {
    manipulate: jest.fn((uri: string) => ({
      renderAsync: () =>
        Promise.resolve({
          saveAsync: () => Promise.resolve({ uri: `${uri}.jpg`, width: 2048, height: 1536 }),
        }),
    })),
  },
}));

jest.mock('expo-file-system', () => ({
  File: class {
    size = 123_456;
  },
}));

jest.mock('expo-file-system/legacy', () => ({
  FileSystemUploadType: { BINARY_CONTENT: 0, MULTIPART: 1 },
  uploadAsync: jest.fn(() => Promise.resolve({ status: 200, body: '', headers: {} })),
}));

jest.mock('socket.io-client', () => ({
  io: (url: string, options: never) =>
    jest.requireActual('./fake-socket').createSocket(url, options),
}));
