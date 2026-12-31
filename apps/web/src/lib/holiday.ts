/** Satıcının tatil ekranı (`GET /v1/me/holiday`, ADR-0136). Günler marketin yerel takvimindedir. */
export interface HolidayView {
  readonly enabled: boolean;
  /** Dönüş anı; tatilde değilse null. */
  readonly until: string | null;
  readonly returnDay: string | null;
  readonly min: string;
  readonly max: string;
  readonly listings: number;
  readonly openOrders: number;
}

const DAY_MS = 86_400_000;
/** Tek dokunuşla seçilen süreler (gün). */
const PRESET_DAYS = [3, 7, 14, 30] as const;

const at = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Hazır süreler ve dönüş günleri; izin verilen aralığı aşan süre gösterilmez. */
export function holidayPresets(
  min: string,
  max: string,
): readonly { readonly days: number; readonly day: string }[] {
  // En erken dönüş yarındır: bugün, ondan bir gün öncesi.
  const today = at(min) - DAY_MS;
  return PRESET_DAYS.map((days) => ({
    days,
    day: new Date(today + days * DAY_MS).toISOString().slice(0, 10),
  })).filter(({ day }) => day >= min && day <= max);
}

/** Dönüşe kaç gece kaldı (en az 1): dönüş günü seçilebilecek en erken günden sayılır. */
export const daysLeft = (returnDay: string, min: string): number =>
  Math.max(1, Math.round((at(returnDay) - at(min)) / DAY_MS) + 1);
