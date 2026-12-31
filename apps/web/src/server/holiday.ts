import type { HolidayView } from '../lib/holiday';
import { api } from './api';

/** Satıcının tatil ekranı (ADR-0136); alınamazsa null, sayfa panelsiz çizilir. */
export async function loadHoliday(): Promise<HolidayView | null> {
  const result = await api<HolidayView>('/v1/me/holiday');
  return result.ok ? result.data : null;
}
