import type { DepartmentId } from '@argus/config';
import { getTranslations } from 'next-intl/server';
import type { SearchState } from '../../lib/search-url';
import { loadDepartmentMenu, storeSearchHref } from '../../server/departments';
import { DepartmentMenu } from './department-menu';

/**
 * Mağazalar araç çubuğu (giydirme d4, trendyol düzeni): Mağazalar sayfasında, mağaza aramasında ve
 * mağaza görünümündeki kategori sayfalarında durur. Bulunulan bölüm ya da raf işaretlenir.
 */
export async function StoreToolbar({ state }: { readonly state?: SearchState }) {
  const t = await getTranslations('web');
  const [departments, drops, best] = await Promise.all([
    loadDepartmentMenu(),
    storeSearchHref({ priceDrop: true }),
    storeSearchHref({ sort: 'bestselling' }),
  ]);
  const active: DepartmentId | null = state?.department ?? null;
  return (
    <DepartmentMenu
      departments={departments}
      active={active}
      shelves={[
        {
          id: 'drops',
          name: t('storefront.priceDrops'),
          href: drops,
          current: state?.priceDrop === true,
        },
        {
          id: 'best',
          name: t('storefront.bestSellers'),
          href: best,
          current: state?.sort === 'bestselling',
        },
      ]}
    />
  );
}
