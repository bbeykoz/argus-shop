import { getMarketConfig } from '@argus/config';
import { formatMoney } from '@argus/i18n';
import { LOCALES, money, type Locale } from '@argus/types';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { DEFAULT_MARKET } from './i18n';

export default function App() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language as Locale;
  const config = getMarketConfig(DEFAULT_MARKET);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('appName')}</Text>
      <Text style={styles.hello}>{t('hello', { market: t(`market.${DEFAULT_MARKET}`) })}</Text>
      <Text>
        {t('samplePrice')}: {formatMoney(money(123_456, config.currency), locale)}
      </Text>
      <View style={styles.languages} accessibilityLabel={t('language.label')}>
        {LOCALES.map((l) => (
          <Pressable key={l} onPress={() => void i18n.changeLanguage(l)} accessibilityRole="button">
            <Text style={l === locale ? styles.active : undefined}>{t(`language.${l}`)}</Text>
          </Pressable>
        ))}
      </View>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  title: { fontSize: 28, fontWeight: '700' },
  hello: { fontSize: 18, textAlign: 'center' },
  languages: { flexDirection: 'row', gap: 16, marginTop: 12 },
  active: { fontWeight: '700', textDecorationLine: 'underline' },
});
