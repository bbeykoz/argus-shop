/** Kullanıcının yaptırımları (API `GET /v1/me/penalties`, ADR-0048). */

export type PenaltyLevel = 'WARNING' | 'RESTRICTION' | 'SUSPENSION' | 'BAN';
export type AppealStatus = 'PENDING' | 'UPHELD' | 'REVOKED';

export interface PenaltyItem {
  readonly id: string;
  readonly level: PenaltyLevel;
  readonly reason: string;
  readonly statement: string;
  readonly automated: boolean;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly active: boolean;
  readonly revokedAt: string | null;
  readonly createdAt: string;
  readonly appealUntil: string;
  readonly canAppeal: boolean;
  readonly appeal: {
    readonly status: AppealStatus;
    readonly statement: string;
    readonly decisionNote: string | null;
    readonly createdAt: string;
    readonly decidedAt: string | null;
  } | null;
}

export interface MyPenalties {
  readonly status: string;
  readonly until: string | null;
  readonly items: readonly PenaltyItem[];
}

/** Yaptırımın ekrandaki durumu: kaldırıldı, sürüyor veya bitti. */
export function penaltyState(item: Pick<PenaltyItem, 'active' | 'revokedAt'>) {
  if (item.revokedAt) return 'revoked' as const;
  return item.active ? ('active' as const) : ('ended' as const);
}
