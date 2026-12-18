import { act, render, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { Text } from 'react-native';
import i18n from '../i18n';
import { PreferencesProvider, usePreferences, type Preferences } from './preferences';

let prefs: Preferences;

function Probe() {
  prefs = usePreferences();
  return (
    <Text testID="prefs">{`${prefs.market ?? '-'}:${prefs.locale}:${String(prefs.biometric)}`}</Text>
  );
}

describe('PreferencesProvider', () => {
  it('ilk açılışta market seçilmemiş, dil cihazdan gelir', async () => {
    await render(
      <PreferencesProvider>
        <Probe />
      </PreferencesProvider>,
    );
    // jest-expo, cihaz dilini en-US olarak taklit eder.
    await waitFor(() => expect(screen.getByTestId('prefs')).toHaveTextContent('-:en:false'));
    expect(prefs.deviceId).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(i18n.language).toBe('en');
  });

  it('saklı tercihleri yükler', async () => {
    await SecureStore.setItemAsync('argus.market', 'BG');
    await SecureStore.setItemAsync('argus.locale', 'tr');
    await SecureStore.setItemAsync('argus.biometric', 'on');
    await render(
      <PreferencesProvider>
        <Probe />
      </PreferencesProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('prefs')).toHaveTextContent('BG:tr:true'));
  });

  it('market, dil ve kilit seçimlerini kaydeder', async () => {
    await render(
      <PreferencesProvider>
        <Probe />
      </PreferencesProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('prefs')).toHaveTextContent('-:en:false'));

    await act(() => prefs.chooseMarket('BG'));
    // Açıkça seçilmiş dil yok: cihaz dili (en) BG'de de destekleniyor.
    expect(screen.getByTestId('prefs')).toHaveTextContent('BG:en:false');

    await act(() => prefs.chooseLocale('bg'));
    await act(() => prefs.setBiometric(true));
    expect(screen.getByTestId('prefs')).toHaveTextContent('BG:bg:true');
    expect(i18n.language).toBe('bg');
    expect(await SecureStore.getItemAsync('argus.market')).toBe('BG');
    expect(await SecureStore.getItemAsync('argus.locale')).toBe('bg');

    await act(() => prefs.setBiometric(false));
    expect(await SecureStore.getItemAsync('argus.biometric')).toBeNull();
  });

  it('sağlayıcı dışında kullanılırsa hata verir', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(render(<Probe />)).rejects.toThrow('PreferencesProvider');
  });
});
