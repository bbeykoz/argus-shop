import { formatAmountInput, formatMoney } from '@argus/i18n';
import { buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { CloseRequest } from '../../../../components/buy-requests/close-request';
import { NotePaper } from '../../../../components/buy-requests/note-paper';
import { OfferPicker } from '../../../../components/buy-requests/offer-picker';
import { RenewRequest } from '../../../../components/buy-requests/renew-request';
import { CardGrid, ListingCard } from '../../../../components/listing/listing-card';
import { ReportForm } from '../../../../components/reviews/report-form';
import { serverEnv } from '../../../../env';
import { getPathname, Link } from '../../../../i18n/navigation';
import { daysLeft, requestLook, type BuyRequestDetail } from '../../../../lib/buy-requests';
import { alternateLanguages } from '../../../../lib/listing-seo';
import { reportBuyRequestAction } from '../../../../server/actions/buy-requests';
import { loadBuyRequest, loadBuyRequestViewer } from '../../../../server/buy-requests';
import { pageContext } from '../../../../server/context';
import { currentUser } from '../../../../server/session';

type Props = PageProps<'/[locale]/wanted/[id]'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const request = await loadBuyRequest((await params).id);
  if (!request) return {};
  const { market, locale, config } = await pageContext();
  const base = serverEnv().siteUrls[market];
  const path = (l: typeof locale) =>
    getPathname({ href: { pathname: '/wanted/[id]', params: { id: request.id } }, locale: l });
  return {
    title: request.title,
    ...(request.description ? { description: request.description.slice(0, 160) } : {}),
    // Kapanan ve süresi dolan alım ilanı okunur ama arama motoruna verilmez.
    ...(request.state === 'ACTIVE' ? {} : { robots: { index: false } }),
    alternates: {
      canonical: `${base}${path(locale)}`,
      languages: alternateLanguages(base, config.defaultLocale, path),
    },
  };
}

/** Alım ilanı: ne arandığı, gelen öneriler; satıcıya önerme, sahibine kapatma kutusu (ADR-0134). */
export default async function WantedDetailPage({ params }: Props) {
  const request = await loadBuyRequest((await params).id);
  if (!request) notFound();
  const [t, tNote, { locale, date }] = await Promise.all([
    getTranslations('web.buyRequests.detail'),
    getTranslations('web.buyRequests'),
    pageContext(),
  ]);
  const { category, budget, offers } = request;
  const active = request.state === 'ACTIVE';
  const mine = (await loadBuyRequestViewer(request.id))?.mine ?? false;
  const path = category?.map((node) => node.slug) ?? [];
  const facts = [
    { key: 'category', name: t('category'), value: category?.map((c) => c.name).join(' › ') },
    { key: 'place', name: t('place'), value: request.place.join(', ') || tNote('anywhere') },
    { key: 'until', name: t('until'), value: date(request.expiresAt) },
  ].filter((fact) => fact.value);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:py-10">
      <nav>
        <Link href="/wanted" className="text-sm font-medium text-primary hover:underline">
          <span aria-hidden>‹</span> {tNote('title')}
        </Link>
      </nav>
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <NotePaper
          look={requestLook(request)}
          offerCount={request.offerCount}
          className="want-large"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="want-stamp">
              {active ? tNote('badge') : tNote(`state.${request.state}`)}
            </span>
            <span className="want-soft text-sm font-semibold">
              {active ? tNote('daysLeft', { days: daysLeft(request.expiresAt, Date.now()) }) : null}
            </span>
          </div>
          <h1
            lang={request.locale}
            className="text-balance text-3xl font-black leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-4xl"
            data-testid="wanted-detail-title"
          >
            {request.title}
          </h1>
          {request.description ? (
            <p
              lang={request.locale}
              className="max-w-prose whitespace-pre-line [overflow-wrap:anywhere]"
            >
              {request.description}
            </p>
          ) : null}
          <p className="flex flex-col">
            <span className="want-soft text-sm">{tNote('budget')}</span>
            <span className="text-3xl font-black tabular-nums" data-testid="wanted-detail-budget">
              {budget ? formatMoney(budget, locale, { trimZeros: true }) : tNote('openBudget')}
            </span>
          </p>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {facts.map(({ key, name, value }) => (
              <div key={key} className={key === 'category' ? 'sm:col-span-2' : undefined}>
                <dt className="want-soft">{name}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="want-soft text-sm">
            {t('author', { name: request.author })}
            {' · '}
            {t('published', { date: date(request.createdAt) })}
          </p>
        </NotePaper>

        <div className="flex flex-col gap-4">
          <SidePanel request={request} />
          {path.length > 0 ? (
            <div className="flex flex-col gap-2">
              {budget ? (
                <Link
                  href={{
                    pathname: '/[...path]',
                    params: { path },
                    query: { max: formatAmountInput(budget.amountMinor, budget.currency, locale) },
                  }}
                  className={buttonVariants({ variant: 'outline' })}
                  data-testid="wanted-search-budget"
                >
                  {t('searchBudget')}
                </Link>
              ) : null}
              <Link
                href={{ pathname: '/[...path]', params: { path } }}
                className={buttonVariants({ variant: budget ? 'ghost' : 'outline' })}
              >
                {t('search')}
              </Link>
            </div>
          ) : null}
        </div>
      </div>

      <section aria-labelledby="wanted-offers" className="flex flex-col gap-4">
        <h2 id="wanted-offers" className="text-2xl font-bold">
          {t('offersTitle', { count: offers.length })}
        </h2>
        {offers.length === 0 ? (
          <p className="text-muted-foreground" data-testid="wanted-no-offers">
            {mine ? t('offersEmptyOwner') : active ? t('offersEmpty') : t('closed')}
          </p>
        ) : (
          <CardGrid testId="wanted-offers">
            {offers.map((card) => (
              <li key={card.id}>
                <ListingCard card={card} locale={locale} />
              </li>
            ))}
          </CardGrid>
        )}
      </section>
    </div>
  );
}

/** Ziyaretçiye göre kutu: sahibi kapatır, satıcı ilanını önerir, girişsiz ziyaretçi giriş yapar. */
async function SidePanel({ request }: { readonly request: BuyRequestDetail }) {
  const [t, tOwner, tDetail, me, viewer, { locale, config }] = await Promise.all([
    getTranslations('web.buyRequests.offer'),
    getTranslations('web.buyRequests.owner'),
    getTranslations('web.buyRequests.detail'),
    currentUser(),
    loadBuyRequestViewer(request.id),
    pageContext(),
  ]);
  const active = request.state === 'ACTIVE';
  const expired = request.state === 'EXPIRED';
  if (viewer?.mine) {
    return (
      <Card className="flex flex-col gap-3" data-testid="wanted-owner">
        <h2 className="text-lg font-bold">{tOwner('title')}</h2>
        <p className="text-sm">
          {active
            ? tOwner('text')
            : expired
              ? tOwner('expired', { days: config.buyRequests.days })
              : tDetail('closed')}
        </p>
        {active ? <CloseRequest id={request.id} /> : null}
        {expired ? <RenewRequest id={request.id} /> : null}
      </Card>
    );
  }
  const leaf = request.category?.at(-1);
  const login = getPathname({
    href: {
      pathname: '/login',
      query: {
        next: getPathname({
          href: { pathname: '/wanted/[id]', params: { id: request.id } },
          locale,
        }),
      },
    },
    locale,
  });
  return (
    <Card className="flex flex-col gap-3" data-testid="wanted-seller">
      <h2 className="text-lg font-bold">{t('title')}</h2>
      {!active ? (
        <p className="text-sm">{tDetail('closed')}</p>
      ) : (
        <>
          <p className="text-sm">{t('text')}</p>
          {!me ? (
            <a href={login} className={buttonVariants()} data-testid="wanted-login">
              {t('login')}
            </a>
          ) : !viewer ? (
            <p className="text-sm text-muted-foreground">{t('otherMarket')}</p>
          ) : viewer.listings.length > 0 ? (
            <OfferPicker
              requestId={request.id}
              listings={viewer.listings}
              max={config.buyRequests.offersPerRequest}
              locale={locale}
            />
          ) : (
            <>
              <p className="text-sm text-muted-foreground" data-testid="wanted-no-listings">
                {t('none')}
              </p>
              <Link
                href={{
                  pathname: '/post-listing',
                  ...(leaf ? { query: { category: leaf.id } } : {}),
                }}
                className={buttonVariants({ variant: 'outline' })}
              >
                {t('post')}
              </Link>
            </>
          )}
        </>
      )}
      {me && viewer ? <ReportForm subjectId={request.id} report={reportBuyRequestAction} /> : null}
    </Card>
  );
}
