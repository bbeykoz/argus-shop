import { buttonVariants } from '@argus/ui';
import { getLocale, getTranslations } from 'next-intl/server';
import { SearchBox } from '../../components/search-box';
import { WorldStrip } from '../../components/world/world-strip';
import { getPathname, Link } from '../../i18n/navigation';
import { loadCategoryTree } from '../../server/listings';

/**
 * Bulunamayan sayfa (görsel 1): sitenin başlığı ve alt bilgisiyle, ziyaretçinin dilinde. Arama ve
 * kategoriler çıkış yolu verir.
 */
export default async function NotFoundPage() {
  const [t, locale, tree] = await Promise.all([
    getTranslations('web.notFound'),
    getLocale(),
    loadCategoryTree(),
  ]);
  return (
    <div className="mx-auto flex max-w-7xl flex-col items-center gap-8 px-4 py-14 text-center sm:py-20">
      <p
        aria-hidden
        className="bg-gradient-to-br from-primary to-price bg-clip-text text-[7rem] font-black leading-none tracking-tighter text-transparent sm:text-[11rem]"
      >
        404
      </p>
      <div className="flex max-w-xl flex-col gap-2">
        <h1 className="text-3xl font-extrabold" data-testid="not-found-title">
          {t('title')}
        </h1>
        <p className="text-muted-foreground">{t('body')}</p>
      </div>
      <SearchBox
        action={getPathname({ href: '/search', locale })}
        place="home"
        className="w-full max-w-xl text-left"
      />
      {tree.length > 0 ? (
        <section aria-labelledby="not-found-categories" className="flex w-full flex-col gap-3">
          <h2 id="not-found-categories" className="font-semibold">
            {t('categories')}
          </h2>
          <div className="overflow-hidden rounded-2xl border border-border">
            <WorldStrip roots={tree} label={t('categories')} />
          </div>
        </section>
      ) : null}
      <Link
        href={{ pathname: '/', query: { sec: '1' } }}
        className={buttonVariants({ variant: 'outline' })}
      >
        {t('home')}
      </Link>
    </div>
  );
}
