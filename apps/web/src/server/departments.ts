import type { DepartmentId } from '@argus/config';
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';
import { departmentMenu, type MenuDepartment } from '../lib/departments';
import { encodeSearch, type SearchState } from '../lib/search-url';
import { pageContext } from './context';
import { loadCategoryTree } from './listings';
import { categoryPathname, searchPathname } from './search-pages';

/** Mağaza aramasının adresi (`/tr/arama?store=1…`). */
export async function storeSearchHref(state: Omit<SearchState, 'attributes' | 'store'> = {}) {
  const { locale, config } = await pageContext();
  const { query } = encodeSearch(
    { ...state, store: true, attributes: {} },
    { currency: config.currency, locale },
  );
  return searchPathname(locale, query);
}

/** Araç çubuğunun bölümleri: marketin görünür kategorilerinden, adları ve adresleriyle. */
export const loadDepartmentMenu = cache(async (): Promise<MenuDepartment[]> => {
  const { locale, config } = await pageContext();
  const [tree, t] = await Promise.all([loadCategoryTree(), getTranslations('web.departments')]);
  const query = (state: Omit<SearchState, 'attributes'>) =>
    encodeSearch({ ...state, attributes: {} }, { currency: config.currency, locale }).query;
  return departmentMenu(
    tree,
    {
      category: (path) => categoryPathname(locale, path, query({ store: true })),
      department: (id) => searchPathname(locale, query({ store: true, department: id })),
    },
    {
      department: (id: DepartmentId) => t(`names.${id}`),
      group: (id) => t(`groups.${id}` as 'groups.clothing'),
    },
  );
});
