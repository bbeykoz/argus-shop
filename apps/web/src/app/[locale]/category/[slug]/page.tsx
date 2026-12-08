import { notFound, permanentRedirect } from 'next/navigation';
import { pageContext } from '../../../../server/context';
import { loadCategoryPage } from '../../../../server/listings';
import { categoryPathname } from '../../../../server/search-pages';

/**
 * Faz 2 kategori adresi (`/tr/kategori/otomobil`): Faz 3c'den beri kategoriler kökte
 * (`/tr/vasita/otomobil`). Eski adres kalıcı olarak (308) yeni adrese yönlenir; süzgeçler
 * düşer, çünkü eski parametre adları farklıydı.
 */
export default async function LegacyCategoryPage({
  params,
}: PageProps<'/[locale]/category/[slug]'>) {
  const { slug } = await params;
  const category = await loadCategoryPage(slug);
  const { locale } = await pageContext();
  const path = category?.paths[locale];
  if (!path) notFound();
  permanentRedirect(categoryPathname(locale, path));
}
