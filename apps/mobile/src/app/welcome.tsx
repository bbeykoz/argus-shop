import { listMarketConfigs } from '@argus/config';
import type { Market } from '@argus/types';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Title } from '../components/ui';
import { usePreferences } from '../lib/preferences';
import { MIN_TOUCH, RADIUS, SPACE, TYPE, usePalette } from '../theme';

/** İlk açılış: market seçimi. Cihaz bölgesine göre öneri seçili gelir, kullanıcı değiştirebilir. */
export default function Welcome() {
  const { t } = useTranslation();
  const prefs = usePreferences();
  const palette = usePalette();
  const [selected, setSelected] = useState<Market>(prefs.suggestedMarket);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await prefs.chooseMarket(selected);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]}>
      <Title>{t('welcome.title')}</Title>
      <Body muted>{t('welcome.body')}</Body>
      <View accessibilityRole="radiogroup" style={styles.options}>
        {listMarketConfigs().map((config) => {
          const active = config.code === selected;
          return (
            <Pressable
              key={config.code}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onPress={() => setSelected(config.code)}
              testID={`market-${config.code}`}
              style={[
                styles.option,
                {
                  borderColor: active ? palette.primary : palette.border,
                  backgroundColor: palette.card,
                },
              ]}
            >
              <Text style={[TYPE.heading, { color: palette.foreground }]}>
                {t(`common:market.${config.code}`)}
              </Text>
              {config.code === prefs.suggestedMarket ? (
                <Text style={[TYPE.small, { color: palette.trust }]}>{t('welcome.suggested')}</Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <Button
        label={t('welcome.continue')}
        onPress={() => void submit()}
        busy={busy}
        testID="welcome-continue"
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: SPACE.xl, gap: SPACE.lg, justifyContent: 'center' },
  options: { gap: SPACE.md },
  option: {
    minHeight: MIN_TOUCH,
    borderWidth: 2,
    borderRadius: RADIUS.lg,
    padding: SPACE.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
