import '../i18n';
import 'react-native-gesture-handler/jestSetup';

// Görüntüleyici (ADR-0093): gesture-handler'ın UI çalışma zamanı bağları jest'te (yerel modül yok)
// kurulamaz; reanimated ve worklets JS uygulamalarıyla çalışır (jest.config `resolver`).
jest.mock('react-native-worklets', () => ({
  ...jest.requireActual('react-native-worklets'),
  getUIRuntimeHolder: () => ({}),
}));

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

// Dosya sistemi: belgeler klasörü bellek içi (`./files`); seçilen fotoğraflar var sayılır.
jest.mock('expo-file-system', () => jest.requireActual('./files').fileSystem);

beforeEach(() => {
  jest.requireActual('./files').testFiles.reset();
});

jest.mock('expo-file-system/legacy', () => ({
  FileSystemUploadType: { BINARY_CONTENT: 0, MULTIPART: 1 },
  uploadAsync: jest.fn(() => Promise.resolve({ status: 200, body: '', headers: {} })),
}));

jest.mock('socket.io-client', () => ({
  io: (url: string, options: never) =>
    jest.requireActual('./fake-socket').createSocket(url, options),
}));

// Push (ADR-0074): gerçek cihaz, EAS proje kimliği var, izin henüz sorulmadı. Testler değiştirebilir.
jest.mock('expo-device', () => ({ isDevice: true }));

jest.mock('expo-constants', () => {
  const actual = jest.requireActual('expo-constants');
  const constants = actual.default ?? actual;
  return {
    __esModule: true,
    default: {
      ...constants,
      expoConfig: { ...constants.expoConfig, extra: { eas: { projectId: 'test-project' } } },
    },
  };
});

jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 4 },
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(() => Promise.resolve({ granted: false, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true, canAskAgain: true })),
  getExpoPushTokenAsync: jest.fn(() =>
    Promise.resolve({ type: 'expo', data: 'ExponentPushToken[abcdefghijkl]' }),
  ),
  setNotificationChannelAsync: jest.fn(() => Promise.resolve(null)),
  setBadgeCountAsync: jest.fn(() => Promise.resolve(true)),
  useLastNotificationResponse: jest.fn(() => undefined),
  clearLastNotificationResponse: jest.fn(),
}));

// Kamera (QR okutma, ADR-0075): izin verilmiş; testler `onBarcodeScanned`'i doğrudan çağırır.
jest.mock('expo-camera', () => {
  const { View } = jest.requireActual('react-native');
  return {
    CameraView: (props: Record<string, unknown>) =>
      jest.requireActual('react').createElement(View, props),
    useCameraPermissions: jest.fn(() => [
      { granted: true, canAskAgain: true, status: 'granted' },
      jest.fn(() => Promise.resolve({ granted: true })),
    ]),
  };
});

jest.mock('react-native-qrcode-svg', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ value }: { value: string }) =>
      jest
        .requireActual('react')
        .createElement(View, { testID: 'qr', accessibilityValue: { text: value } }),
  };
});
