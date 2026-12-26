import { LOCALES, type Locale } from '@argus/types';
import type { Database } from '../infra/database-router.js';
import { batches } from './batches.js';

export type Entity = 'CATEGORY' | 'ATTRIBUTE' | 'OPTION';
export type LocalizedText = Readonly<Partial<Record<Locale, string>>>;
/** entityId → alan (`name`, `unit`, `hint`) → dil → metin */
export type TranslationMap = ReadonlyMap<string, ReadonlyMap<string, LocalizedText>>;

type TranslationReader = Pick<Database, 'translation'>;

export async function loadTranslations(
  db: TranslationReader,
  entity: Entity,
  ids: readonly string[],
  locales: readonly Locale[] = LOCALES,
): Promise<TranslationMap> {
  const map = new Map<string, Map<string, Partial<Record<Locale, string>>>>();
  if (ids.length === 0) return map;
  const rows: { entityId: string; field: string; locale: Locale; value: string }[] = [];
  for (const batch of batches(ids)) {
    rows.push(
      ...(await db.translation.findMany({
        where: {
          entity,
          entityId: { in: batch },
          locale: { in: [...locales] },
        },
        select: { entityId: true, field: true, locale: true, value: true },
      })),
    );
  }
  for (const row of rows) {
    const fields = map.get(row.entityId) ?? new Map<string, Partial<Record<Locale, string>>>();
    const text = fields.get(row.field) ?? {};
    text[row.locale] = row.value;
    fields.set(row.field, text);
    map.set(row.entityId, fields);
  }
  return map;
}

/** İstenen dil → market varsayılanı → Türkçe → yedek değer. */
export function pick(
  map: TranslationMap,
  id: string,
  field: string,
  locales: readonly Locale[],
  fallback: string | null = null,
): string | null {
  const text = map.get(id)?.get(field);
  for (const locale of locales) {
    const value = text?.[locale];
    if (value) return value;
  }
  return fallback;
}

/** Bir kaydın tüm dillerdeki metinlerini yazar (varsa günceller). */
export async function writeTranslations(
  db: TranslationReader,
  entity: Entity,
  entityId: string,
  field: string,
  values: LocalizedText,
): Promise<void> {
  for (const locale of LOCALES) {
    const value = values[locale];
    if (value === undefined) continue;
    await db.translation.upsert({
      where: { entity_entityId_locale_field: { entity, entityId, locale, field } },
      create: { entity, entityId, locale, field, value },
      update: { value },
    });
  }
}
