import { BODY_PARTS, BODY_STATES, type BodyPartId, type BodyState } from '@argus/config';

/** Şemada tıklama: boş → orijinal → lokal boyalı → boyalı → değişen → boş. */
export function nextBodyState(current: string): BodyState | '' {
  const index = (BODY_STATES as readonly string[]).indexOf(current);
  if (index === -1) return BODY_STATES[0];
  return BODY_STATES[index + 1] ?? '';
}

/** İlanın alan değerlerinden şemadaki parça durumları (belirtilmeyen parça yok). */
export function bodyStates(
  values: Readonly<Record<string, unknown>>,
): Partial<Record<BodyPartId, BodyState>> {
  const result: Partial<Record<BodyPartId, BodyState>> = {};
  for (const { key, part } of BODY_PARTS) {
    const value = values[key];
    if ((BODY_STATES as readonly unknown[]).includes(value)) result[part] = value as BodyState;
  }
  return result;
}
