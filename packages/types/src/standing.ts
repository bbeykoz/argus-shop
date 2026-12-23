/**
 * Hesap durumu (Faz 7e/7h, ADR-0048, ADR-0051, ADR-0085): yaptırım altındaki hesabın arayüzde
 * kapalı işlemleri. Asıl engel API'dedir (`AccountStandingGuard`); burası yalnızca düğmeleri
 * kapatıp nedenini gösterir. Kısıtlı hesap yeni ilan yayınlayamaz ve yeni sohbet açamaz; askıya
 * alınan ve kalıcı kapatılan hesap yalnızca siparişlerini, cüzdanını, itirazlarını ve gizlilik
 * ayarlarını kullanır.
 */

export type Standing = 'restricted' | 'suspended' | 'banned';

export type Gate =
  | 'publish'
  | 'startConversation'
  | 'message'
  | 'buy'
  | 'favorite'
  | 'saveSearch'
  | 'report'
  /** İlan düzenleme, yayından kaldırma, silme (kısıtlı hesapta açık). */
  | 'manageListings';

/** Kısıtlı hesapta kapalı işlemler. */
export const RESTRICTED_GATES: readonly Gate[] = ['publish', 'startConversation'];

/** Kullanıcı durumundan yaptırım; yaptırım yoksa (etkin, silme bekleyen vb.) null. */
export function standingOf(status: string | null | undefined): Standing | null {
  switch (status) {
    case 'RESTRICTED':
      return 'restricted';
    case 'SUSPENDED':
      return 'suspended';
    case 'BANNED':
      return 'banned';
    default:
      return null;
  }
}

/** İşlem bu durumdaki hesaba kapalı mı. */
export function isBlocked(status: string | null | undefined, gate: Gate): boolean {
  const standing = standingOf(status);
  if (standing === null) return false;
  return standing === 'restricted' ? RESTRICTED_GATES.includes(gate) : true;
}

/** Kısıtlı hesapta kapalı ilan işlemleri (yayın, yenileme, yeniden etkinleştirme). */
const PUBLISH_ACTIONS: readonly string[] = ['publish', 'renew', 'activate'];

/** İlanlarım satırında gösterilebilecek işlemler: yaptırıma göre süzülür. */
export function allowedListingActions<A extends string>(
  status: string | null | undefined,
  actions: readonly A[],
): readonly A[] {
  if (isBlocked(status, 'manageListings')) return [];
  if (!isBlocked(status, 'publish')) return actions;
  return actions.filter((action) => !PUBLISH_ACTIONS.includes(action));
}

/** Bant metninin anahtarı: süreli, süresiz veya kalıcı. */
export function bannerKey(standing: Standing, until: string | null): string {
  if (standing === 'banned') return 'banned';
  return until ? standing : `${standing}Indefinite`;
}
