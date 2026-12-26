import { deliveryParts } from '@argus/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import type { DeliveryTime } from '../lib/api/listing-types';
import { SPACE, TYPE, usePalette } from '../theme';

/**
 * Teslim süresi (ADR-0107): kodlu ilanda "Anında teslim", yeterli gerçek teslim varsa ortancası.
 * İkisi de yoksa hiçbir şey yazılmaz.
 */
export function DeliveryBadge({ time }: { readonly time: DeliveryTime }) {
  const { t } = useTranslation();
  const palette = usePalette();
  if (!time.instant && time.medianSeconds === null) return null;
  return (
    <View style={styles.wrap} testID="delivery-time">
      {time.instant ? (
        <View style={styles.instant}>
          <Ionicons name="flash" size={12} color={palette.trust} />
          <Text style={[TYPE.small, styles.bold, { color: palette.trust }]}>
            {t('listing.delivery.instant')}
          </Text>
        </View>
      ) : null}
      {time.medianSeconds === null ? null : (
        <Text style={[TYPE.small, { color: palette.mutedForeground }]}>
          {t('listing.delivery.median', {
            time: t('listing.delivery.time', deliveryParts(time.medianSeconds)),
          })}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: SPACE.sm },
  instant: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  bold: { fontWeight: '700' },
});
