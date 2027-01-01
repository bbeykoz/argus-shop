import { SKIN_EXTERIOR, SKIN_FLOAT, skinExterior, type SkinExterior } from '@argus/config';
import type { DisplayAttribute } from './listing-api';

/** Kutucuklarda gösterilmeyenler: oyun başlıkta, teslim bilgi tablosunda, aşınma çubuğunda. */
const ELSEWHERE: readonly string[] = ['game', 'deliveryType', SKIN_EXTERIOR, SKIN_FLOAT];

const ICONS: Readonly<Record<string, string>> = {
  accountRegion: 'globe',
  keyRegion: 'globe',
  server: 'monitor',
  gameServer: 'monitor',
  rank: 'trophy',
  targetRank: 'trophy',
  level: 'sparkles',
  serviceType: 'rocket',
  license: 'key',
  firstMail: 'mail',
  mailTransfer: 'repeat',
  nameChange: 'pen',
  phoneVerified: 'phone',
  mediation: 'shield',
  packageContents: 'gift',
  edition: 'disc',
  amount: 'coins',
};

export interface DetailTile {
  readonly icon: string;
  readonly attribute: DisplayAttribute;
}

/** Oyun ilanının bilgi kutucukları (giydirme e3): dolu alanlar, katalog sırasıyla. */
export function detailTiles(attributes: readonly DisplayAttribute[]): DetailTile[] {
  return attributes
    .filter(({ key, value }) => !ELSEWHERE.includes(key) && value !== '')
    .map((attribute) => ({
      icon: Object.hasOwn(ICONS, attribute.key) ? ICONS[attribute.key]! : 'tag',
      attribute,
    }));
}

/** İlanın bitmesine kalan gün (yukarı yuvarlanır); süresi yoksa ya da geçtiyse null. */
export function daysLeft(expiresAt: string | null | undefined, now: Date): number | null {
  if (!expiresAt) return null;
  const left = new Date(expiresAt).getTime() - now.getTime();
  return left > 0 ? Math.ceil(left / 86_400_000) : null;
}

/** İlanın oyunu ya da platformu; seçilmemişse null. */
export function gameOfListing(
  attributes: readonly DisplayAttribute[],
): { readonly value: string; readonly name: string } | null {
  const game = attributes.find((attribute) => attribute.key === 'game');
  return typeof game?.value === 'string'
    ? { value: game.value, name: game.label ?? game.value }
    : null;
}

/** CS2 skininin dış görünümü ve yazılmışsa aşınma değeri (ADR-0150); skin değilse null. */
export function skinOfListing(attributes: readonly DisplayAttribute[]): {
  readonly exterior: SkinExterior;
  readonly name: string;
  readonly wear: number | null;
} | null {
  const chosen = attributes.find((attribute) => attribute.key === SKIN_EXTERIOR);
  const exterior = skinExterior(chosen?.value);
  if (!chosen || !exterior) return null;
  const wear = attributes.find((attribute) => attribute.key === SKIN_FLOAT)?.value;
  return {
    exterior,
    name: chosen.label ?? exterior.code,
    wear: typeof wear === 'number' ? wear : null,
  };
}
