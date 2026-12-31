import 'server-only';
import { cache } from 'react';
import type { GarageView } from '../lib/garage';
import { api } from './api';

/** Kullanıcının garajı; yanıt alınamazsa null (sayfa hata gösterir). */
export const loadGarage = cache(async (): Promise<GarageView | null> => {
  const result = await api<GarageView>('/v1/me/garage');
  return result.ok ? result.data : null;
});
