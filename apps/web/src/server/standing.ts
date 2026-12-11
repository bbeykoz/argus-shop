import { isBlocked, type Gate } from '../lib/standing';
import { currentUser } from './session';

/** Oturumdaki hesaba bu işlem kapalı mı (yaptırım; oturum yoksa açık sayılır). */
export async function blocked(gate: Gate): Promise<boolean> {
  return isBlocked((await currentUser())?.status, gate);
}
