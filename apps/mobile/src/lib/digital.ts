import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import type { DisplayAttribute } from './api/listing-types';

type IconName = ComponentProps<typeof Ionicons>['name'];

const ICONS: Readonly<Record<string, IconName>> = {
  game: 'game-controller-outline',
  deliveryType: 'flash-outline',
  accountRegion: 'globe-outline',
  keyRegion: 'globe-outline',
  server: 'server-outline',
  gameServer: 'server-outline',
  rank: 'trophy-outline',
  targetRank: 'trophy-outline',
  level: 'trending-up-outline',
  serviceType: 'rocket-outline',
  license: 'key-outline',
  firstMail: 'mail-outline',
  mailTransfer: 'swap-horizontal-outline',
  nameChange: 'create-outline',
  phoneVerified: 'call-outline',
  mediation: 'shield-checkmark-outline',
  packageContents: 'gift-outline',
  edition: 'disc-outline',
  amount: 'cash-outline',
};

export interface DetailTile {
  readonly icon: IconName;
  readonly attribute: DisplayAttribute;
}

/** Dijital ilanın bilgi kutucukları (giydirme e3): dolu alanlar, katalog sırasıyla. */
export function detailTiles(attributes: readonly DisplayAttribute[]): DetailTile[] {
  return attributes
    .filter(({ value }) => value !== '')
    .map((attribute) => ({
      icon: Object.hasOwn(ICONS, attribute.key) ? ICONS[attribute.key]! : 'pricetag-outline',
      attribute,
    }));
}
