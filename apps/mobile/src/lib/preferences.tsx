import type { Locale, Market } from '@argus/types';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import i18n, { deviceLocaleTags, deviceRegions } from '../i18n';
import { resolveLocale, suggestMarket } from './market';
import { loadDeviceId, loadPreferences, savePreference } from './storage';

export interface Preferences {
  /** Market seçilmemişse `null`: ilk açılışta market ekranı gösterilir. */
  readonly market: Market | null;
  /** Market seçilene kadar önerilen market (cihaz bölgesinden). */
  readonly suggestedMarket: Market;
  readonly locale: Locale;
  readonly biometric: boolean;
  readonly deviceId: string;
  chooseMarket(market: Market): Promise<void>;
  chooseLocale(locale: Locale): Promise<void>;
  setBiometric(on: boolean): Promise<void>;
}

const PreferencesContext = createContext<Preferences | null>(null);

interface State {
  readonly market: Market | null;
  readonly locale: Locale;
  /** Kullanıcının açıkça seçtiği dil; seçmediyse dil cihazdan çıkarılır. */
  readonly chosenLocale: Locale | null;
  readonly biometric: boolean;
  readonly deviceId: string;
}

/** Market, dil ve biyometrik kilit tercihleri; cihazda saklanır. Yüklenene kadar hiçbir şey çizmez. */
export function PreferencesProvider({ children }: { readonly children: ReactNode }) {
  const suggestedMarket = useMemo(() => suggestMarket(deviceRegions()), []);
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([loadPreferences(), loadDeviceId()]).then(async ([stored, deviceId]) => {
      const locale = resolveLocale(
        stored.market ?? suggestedMarket,
        stored.locale,
        deviceLocaleTags(),
      );
      await i18n.changeLanguage(locale);
      if (!active) return;
      setState({
        market: stored.market,
        locale,
        chosenLocale: stored.locale,
        biometric: stored.biometric,
        deviceId,
      });
    });
    return () => {
      active = false;
    };
  }, [suggestedMarket]);

  const chooseLocale = useCallback(async (locale: Locale) => {
    await savePreference.locale(locale);
    await i18n.changeLanguage(locale);
    setState((prev) => (prev ? { ...prev, locale, chosenLocale: locale } : prev));
  }, []);

  const chooseMarket = useCallback(
    async (market: Market) => {
      await savePreference.market(market);
      // Dil yeni marketin desteklediği bir dil olmalı (ör. BG'de Bulgarca varsayılan).
      const locale = resolveLocale(market, state?.chosenLocale ?? null, deviceLocaleTags());
      await i18n.changeLanguage(locale);
      setState((prev) => (prev ? { ...prev, market, locale } : prev));
    },
    [state?.chosenLocale],
  );

  const setBiometric = useCallback(async (on: boolean) => {
    await savePreference.biometric(on);
    setState((prev) => (prev ? { ...prev, biometric: on } : prev));
  }, []);

  const value = useMemo<Preferences | null>(
    () =>
      state
        ? {
            market: state.market,
            locale: state.locale,
            biometric: state.biometric,
            deviceId: state.deviceId,
            suggestedMarket,
            chooseMarket,
            chooseLocale,
            setBiometric,
          }
        : null,
    [state, suggestedMarket, chooseMarket, chooseLocale, setBiometric],
  );

  if (!value) return null;
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): Preferences {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error('usePreferences, PreferencesProvider içinde kullanılmalı');
  return value;
}

/** Testler ve önizleme için sabit tercihler. */
export const PreferencesTestProvider = PreferencesContext.Provider;
