import { buttonVariants, Card } from '@argus/ui';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Link } from '../../i18n/navigation';
import { routing } from '../../i18n/routing';
import { loadCategoryTree } from '../../server/listings';
import { currentUser } from '../../server/session';

const STEPS = ['pay', 'ship', 'release'] as const;

export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('web.home');
  const [me, categories] = await Promise.all([currentUser(), loadCategoryTree()]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-14 px-4 py-10">
      <section className="grid gap-8 rounded-2xl bg-primary px-6 py-12 text-primary-foreground sm:px-10 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-5">
          <h1 className="text-3xl font-bold leading-tight sm:text-4xl" data-testid="hero-title">
            {t('heroTitle')}
          </h1>
          <p className="max-w-xl text-base opacity-90">{t('heroBody')}</p>
          {me ? null : (
            <div className="flex flex-wrap gap-3">
              <Link href="/register" className={buttonVariants({ variant: 'trust', size: 'lg' })}>
                {t('ctaRegister')}
              </Link>
              <Link
                href="/login"
                className={buttonVariants({
                  variant: 'outline',
                  size: 'lg',
                  className: 'border-primary-foreground/40 bg-transparent text-primary-foreground',
                })}
              >
                {t('ctaLogin')}
              </Link>
            </div>
          )}
        </div>
        <ol className="flex flex-col gap-3" aria-label={t('howTitle')}>
          {STEPS.map((step, index) => (
            <li key={step} className="flex gap-3 rounded-xl bg-primary-foreground/10 p-4">
              <span
                aria-hidden
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-trust font-bold text-trust-foreground"
              >
                {index + 1}
              </span>
              <div>
                <p className="font-semibold">{t(`steps.${step}.title`)}</p>
                <p className="text-sm opacity-90">{t(`steps.${step}.body`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="categories" className="flex flex-col gap-4">
        <h2 id="categories" className="text-2xl font-bold">
          {t('categoriesTitle')}
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="home-categories">
          {categories.map((category) => (
            <li key={category.id}>
              {/* Dijital bölüm itemci düzenini koyu temayla izler (tasarım kararı, 1e). */}
              <Link
                href={{ pathname: '/category/[slug]', params: { slug: category.slug } }}
                className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card
                  data-theme={category.key === 'digital' ? 'dark' : undefined}
                  className="flex h-24 items-end p-4 font-semibold hover:border-primary"
                >
                  {category.name}
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
