import type { CategorySchema } from './listing-api';
import type { FilterAttribute } from './search-url';

const FILTER_TYPES = new Set(['SELECT', 'MULTISELECT', 'BOOLEAN', 'NUMBER']);

/** Şemanın süzgeci olan alanları (kategori sayfası süzgeç paneli ve adres adları). */
export function filterAttributes(schema: CategorySchema | null): FilterAttribute[] {
  return (schema?.attributes ?? [])
    .filter((a) => a.filterable && FILTER_TYPES.has(a.type))
    .map((a) => ({ key: a.key, type: a.type, name: a.name, dependsOn: a.dependsOn }));
}
