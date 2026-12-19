import { formatDateTime } from '@argus/i18n';
import { openBrowserAsync } from 'expo-web-browser';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { env } from '../lib/env';
import { localizedUrl } from '@argus/config';
import { deviceTimeZone } from '../lib/messaging';
import { usePreferences } from '../lib/preferences';
import { useSession } from '../lib/session';
import { bannerKey, standingOf } from '../lib/standing';
import { SPACE } from '../theme';
import { Button, Notice } from './ui';

/**
 * Hesap durumu bandı (ADR-0051, ADR-0075): yaptırım altındaki hesapta kapatılamaz. Gerekçe ve
 * itiraz sitedeki yaptırımlar sayfasında (uygulama içi tarayıcı).
 */
export function StandingBanner() {
  const { t } = useTranslation();
  const { me } = useSession();
  const { locale } = usePreferences();
  const timeZone = useMemo(deviceTimeZone, []);
  const standing = standingOf(me?.status);
  if (!me || !standing) return null;
  const until = me.statusUntil ?? null;
  const key = bannerKey(standing, until);
  return (
    <View style={styles.wrap}>
      <Notice tone="warning" testID="standing-banner">
        {t(`standing.banner.${key}`, {
          date: until ? formatDateTime(new Date(until), locale, timeZone) : '',
        })}
      </Notice>
      <Button
        label={t('standing.details')}
        variant="link"
        onPress={() =>
          void openBrowserAsync(localizedUrl(env.siteUrls[me.market], locale, 'accountPenalties'))
        }
        testID="standing-details"
      />
    </View>
  );
}

/** Kapalı işlemin yerinde kısa açıklama. */
export function StandingNote() {
  const { t } = useTranslation();
  const { me } = useSession();
  const standing = standingOf(me?.status);
  if (!standing) return null;
  return (
    <Notice tone="info" testID="standing-note">
      {t(`standing.note.${standing}`)}
    </Notice>
  );
}

const styles = StyleSheet.create({ wrap: { gap: SPACE.xs } });
