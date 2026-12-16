/**
 * Kapora randevusu (Faz 8h, ADR-0060): formdaki tarih-saat market saat dilimindeki duvar
 * saatidir (`datetime-local`, `YYYY-MM-DDTHH:mm`); API'ye UTC ISO olarak gider.
 */

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Verilen anın saat dilimindeki duvar saati (milisaniye, UTC gibi sayılmış). */
function wallClock(at: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(new Date(at))
      .map((p) => [p.type, p.value]),
  );
  return Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
  );
}

/** `YYYY-MM-DDTHH:mm` (saat diliminde) → an. Geçersiz girdide null. */
export function zonedDateTime(local: string, timeZone: string): Date | null {
  const match = LOCAL.exec(local);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number) as [number, number, number, number, number, number];
  const wanted = Date.UTC(y, mo - 1, d, h, mi);
  const check = new Date(wanted);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59) {
    return null;
  }
  // Saat dilimi farkı iki adımda bulunur (yaz saati geçişinde ikinci adım düzeltir).
  let at = wanted - (wallClock(wanted, timeZone) - wanted);
  at = wanted - (wallClock(at, timeZone) - at);
  return new Date(at);
}

/** An → `datetime-local` değeri (saat diliminde). */
export function toLocalInput(at: Date, timeZone: string): string {
  return new Date(wallClock(at.getTime(), timeZone)).toISOString().slice(0, 16);
}

/** Satıcının kalan randevu değişikliği; randevu yoksa null (ilk giriş). */
export function reschedulesLeft(
  appointment: { readonly at: string | null; readonly changes: number },
  max: number,
): number | null {
  return appointment.at ? Math.max(0, max - appointment.changes) : null;
}
