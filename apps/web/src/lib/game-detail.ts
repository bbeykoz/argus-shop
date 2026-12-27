import type { DisplayAttribute } from './listing-api';

/** Kutucuklarda gösterilmeyen alanlar: oyun başlıkta, teslim bilgi tablosunda. */
const ELSEWHERE: readonly string[] = ['game', 'deliveryType'];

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
