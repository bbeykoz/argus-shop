import * as SecureStore from 'expo-secure-store';
import { createSecureTokenStore, loadDeviceId, loadPreferences, savePreference } from './storage';

const SESSION = {
  accessToken: 'a',
  refreshToken: 'r',
  refreshTokenExpiresAt: '2099-01-01T00:00:00.000Z',
};

describe('createSecureTokenStore', () => {
  it('oturumu yalnızca bu cihazda, kilit açıkken okunur biçimde saklar', async () => {
    const store = createSecureTokenStore();
    await store.set(SESSION);

    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      'argus.session',
      JSON.stringify(SESSION),
      { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY },
    );
    expect(await createSecureTokenStore().get()).toEqual(SESSION);
  });

  it('bozuk veya eksik kayıt oturum sayılmaz', async () => {
    await SecureStore.setItemAsync('argus.session', '{bozuk');
    expect(await createSecureTokenStore().get()).toBeNull();
    await SecureStore.setItemAsync('argus.session', JSON.stringify({ accessToken: 'a' }));
    expect(await createSecureTokenStore().get()).toBeNull();
  });

  it('süresi dolmuş yenileme tokenını siler', async () => {
    await SecureStore.setItemAsync(
      'argus.session',
      JSON.stringify({ ...SESSION, refreshTokenExpiresAt: '2000-01-01T00:00:00.000Z' }),
    );
    expect(await createSecureTokenStore().get()).toBeNull();
    expect(await SecureStore.getItemAsync('argus.session')).toBeNull();
  });

  it('clear oturumu siler', async () => {
    const store = createSecureTokenStore();
    await store.set(SESSION);
    await store.clear();
    expect(await store.get()).toBeNull();
    expect(await createSecureTokenStore().get()).toBeNull();
  });
});

describe('loadDeviceId', () => {
  it('ilk açılışta rastgele kimlik üretir, sonra aynısını döner', async () => {
    const first = await loadDeviceId();
    expect(first).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(await loadDeviceId()).toBe(first);
  });

  it('geçersiz kayıtlı kimliği yeniler', async () => {
    await SecureStore.setItemAsync('argus.device', 'kısa');
    expect(await loadDeviceId()).not.toBe('kısa');
  });
});

describe('tercihler', () => {
  it('kayıt yoksa boş tercih döner', async () => {
    expect(await loadPreferences()).toEqual({ market: null, locale: null, biometric: false });
  });

  it('market, dil ve biyometrik tercihini saklar; geçersiz değerleri yok sayar', async () => {
    await savePreference.market('BG');
    await savePreference.locale('tr');
    await savePreference.biometric(true);
    expect(await loadPreferences()).toEqual({ market: 'BG', locale: 'tr', biometric: true });

    await savePreference.biometric(false);
    await SecureStore.setItemAsync('argus.market', 'XX');
    await SecureStore.setItemAsync('argus.locale', 'de');
    expect(await loadPreferences()).toEqual({ market: null, locale: null, biometric: false });
  });
});
