import type { MyPenalties } from '../lib/penalties';
import { api } from './api';

/** Oturumdaki kullanıcının yaptırımları; okunamazsa null. */
export async function loadMyPenalties(): Promise<MyPenalties | null> {
  const result = await api<MyPenalties>('/v1/me/penalties');
  return result.ok ? result.data : null;
}
