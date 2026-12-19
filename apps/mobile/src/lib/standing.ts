/**
 * Hesap durumu (Faz 7h, ADR-0051, ADR-0075): yaptırım altındaki hesapta bant ve kapalı işlemler.
 * Asıl engel API'dedir; burası düğmeleri kapatıp nedenini gösterir. Web `lib/standing.ts` ile aynı.
 */

export type Standing = 'restricted' | 'suspended' | 'banned';

export type Gate = 'publish' | 'startConversation' | 'buy';

const RESTRICTED_GATES: readonly Gate[] = ['publish', 'startConversation'];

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

export function isBlocked(status: string | null | undefined, gate: Gate): boolean {
  const standing = standingOf(status);
  if (standing === null) return false;
  return standing === 'restricted' ? RESTRICTED_GATES.includes(gate) : true;
}

/** Bant metninin anahtarı: süreli, süresiz veya kalıcı. */
export function bannerKey(standing: Standing, until: string | null): string {
  if (standing === 'banned') return 'banned';
  return until ? standing : `${standing}Indefinite`;
}
