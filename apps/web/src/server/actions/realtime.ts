'use server';

import { serverEnv } from '../../env';
import { api } from '../api';

export interface RealtimeTicket {
  /** Socket.IO sunucusunun kökü ve yolu. */
  readonly url: string;
  readonly path: string;
  /** 60 sn içinde, bir kez kullanılır. */
  readonly ticket: string;
  readonly expiresIn: number;
}

/**
 * Gerçek zamanlı bağlantı bileti (ADR-0026). Erişim tokenı sunucuda kalır; tarayıcı yalnızca
 * tek kullanımlık bileti görür. Her bağlanma ve yeniden bağlanma yeni bilet ister. Oturum
 * yoksa veya API erişilemezse null: arayüz gerçek zamanlı olmadan (yenileyerek) çalışır.
 */
export async function realtimeTicketAction(): Promise<RealtimeTicket | null> {
  const result = await api<Omit<RealtimeTicket, 'url'>>('/v1/realtime/tickets', {
    method: 'POST',
  });
  if (!result.ok) return null;
  return { ...result.data, url: serverEnv().realtimeUrl };
}
