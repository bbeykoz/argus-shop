import type { PenaltiesConfig, PenaltyLevel, PenaltyReason } from '@argus/config';

const DAY_MS = 86_400_000;

/** Ağırlık sırası: öneri ve durum hesabı en ağır etkin yaptırımı alır. */
export const LEVEL_RANK: Record<PenaltyLevel, number> = {
  WARNING: 0,
  RESTRICTION: 1,
  SUSPENSION: 2,
  BAN: 3,
};
const BY_RANK: readonly PenaltyLevel[] = ['WARNING', 'RESTRICTION', 'SUSPENSION', 'BAN'];

/** Yaptırımın sürelisi: uyarı ve kalıcı kapatmanın bitişi yoktur. */
export const isTimed = (level: PenaltyLevel) => level === 'RESTRICTION' || level === 'SUSPENSION';

/** Hesabın yaptırımla değişebilen durumları; silme ve anonimleştirme durumlarına dokunulmaz. */
export const STANDING_STATUSES = ['ACTIVE', 'RESTRICTED', 'SUSPENDED', 'BANNED'] as const;
export type StandingStatus = (typeof STANDING_STATUSES)[number];

const STATUS_OF: Record<Exclude<PenaltyLevel, 'WARNING'>, StandingStatus> = {
  RESTRICTION: 'RESTRICTED',
  SUSPENSION: 'SUSPENDED',
  BAN: 'BANNED',
};

export interface PenaltyRow {
  readonly level: PenaltyLevel;
  readonly reason: PenaltyReason;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
  readonly revokedAt: Date | null;
  readonly createdAt: Date;
}

/** Şu an yürürlükte mi: kaldırılmamış, başlamış ve süresi dolmamış. */
export function isActive(p: PenaltyRow, now: Date): boolean {
  return !p.revokedAt && p.startsAt <= now && (p.endsAt === null || p.endsAt > now);
}

export interface Standing {
  readonly status: StandingStatus;
  /** Durumun bitişi (aynı seviyedeki en geç bitiş); süresizse veya etkin hesapta null. */
  readonly until: Date | null;
}

/**
 * Etkin yaptırımlardan hesap durumu (ADR-0048): kalıcı kapatma > askıya alma > kısıtlama.
 * Aynı seviyede birden fazla yaptırım varsa en geç biten (süresiz olan) belirler.
 */
export function standingOf(penalties: readonly PenaltyRow[], now: Date): Standing {
  const active = penalties.filter((p) => p.level !== 'WARNING' && isActive(p, now));
  if (active.length === 0) return { status: 'ACTIVE', until: null };
  const top = active.reduce((a, b) => (LEVEL_RANK[b.level] > LEVEL_RANK[a.level] ? b : a)).level;
  const same = active.filter((p) => p.level === top);
  const open = same.some((p) => p.endsAt === null);
  const until = open ? null : new Date(Math.max(...same.map((p) => p.endsAt!.getTime())));
  return { status: STATUS_OF[top as Exclude<PenaltyLevel, 'WARNING'>], until };
}

/**
 * Görevliye önerilen seviye: geçmiş süredeki kaldırılmamış en ağır yaptırımın bir üstü; geçmiş
 * yoksa uyarı. Ağır ihlal gerekçesinde öneri en az askıya almadır (basamak atlar).
 */
export function suggestLevel(
  history: readonly PenaltyRow[],
  reason: PenaltyReason | undefined,
  config: PenaltiesConfig,
  now: Date,
): PenaltyLevel {
  const since = now.getTime() - config.historyDays * DAY_MS;
  const counted = history.filter((p) => !p.revokedAt && p.createdAt.getTime() >= since);
  const worst = counted.length
    ? Math.max(...counted.map((p) => LEVEL_RANK[p.level]))
    : LEVEL_RANK.WARNING - 1;
  let rank = Math.min(worst + 1, LEVEL_RANK.BAN);
  if (reason && config.severeReasons.includes(reason)) {
    rank = Math.max(rank, LEVEL_RANK.SUSPENSION);
  }
  return BY_RANK[rank]!;
}

/** Süreli yaptırımın bitişi; gün verilmezse market varsayılanı. Süresizse null. */
export function endsAtFor(
  level: PenaltyLevel,
  days: number | undefined,
  config: PenaltiesConfig,
  now: Date,
): Date | null {
  if (!isTimed(level)) return null;
  const length = days ?? config.defaultDays[level as 'RESTRICTION' | 'SUSPENSION'];
  return new Date(now.getTime() + length * DAY_MS);
}

/** İtirazın son günü: yaptırımın verildiği andan market ayarındaki gün kadar. */
export function appealDeadline(createdAt: Date, config: PenaltiesConfig): Date {
  return new Date(createdAt.getTime() + config.appealDays * DAY_MS);
}
