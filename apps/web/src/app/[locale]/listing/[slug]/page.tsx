import {
  columnsForCategoryKey,
  getMarketConfig,
  isPropertyIndexCategory,
  loanKind,
  outfitPlace,
  runningCostCar,
} from '@argus/config';
import { formatMoney, formatPrice, slugify } from '@argus/i18n';
import { listingIdFromParam, listingSlugParam, type Locale } from '@argus/types';
import { Alert, buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, permanentRedirect } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';
import { AwayNote } from '../../../../components/holiday/away-note';
import { AddToCart } from '../../../../components/cart/add-to-cart';
import { ProductCoupons } from '../../../../components/coupons/store-coupons';
import { GameCard } from '../../../../components/games/game-card';
import { GameDetail } from '../../../../components/games/game-detail';
import { TiltArea } from '../../../../components/games/tilt-area';
import { ProductMultiBuys } from '../../../../components/multi-buy/product-multi-buy';
import { ProductReviews } from '../../../../components/reviews/product-reviews';
import { SellerReviews, type ReviewsTarget } from '../../../../components/reviews/seller-reviews';
import { StockNote } from '../../../../components/store/stock-note';
import { VariantBuy } from '../../../../components/variants/variant-buy';
import { VariantProvider } from '../../../../components/variants/variant-context';
import { VariantPicker } from '../../../../components/variants/variant-picker';
import { VariantPrice } from '../../../../components/variants/variant-price';
import { FavoriteButton } from '../../../../components/listing/favorite-button';
import { CardGrid, ListingCard } from '../../../../components/listing/listing-card';
import { ListingGallery } from '../../../../components/listing/listing-gallery';
import { ListingNote } from '../../../../components/listing/listing-note';
import { ListingMap } from '../../../../components/listing/listing-map';
import { ListingPreview } from '../../../../components/listing/listing-preview';
import { chatFacts } from '../../../../lib/quick-chat';
import { ContactSeller, MakeOffer } from '../../../../components/messaging/contact-seller';
import { ProductCard } from '../../../../components/secondhand/product-card';
import { ProductDetail } from '../../../../components/secondhand/product-detail';
import { RecentlyViewedTracker } from '../../../../components/listing/recently-viewed';
import { Questions } from '../../../../components/listing/questions';
import { ReportDialog } from '../../../../components/listing/report-dialog';
import { SellerCard } from '../../../../components/listing/seller-card';
import { ListingViewBeacon } from '../../../../components/listing/view-beacon';
import { ShareButton } from '../../../../components/listing/share-button';
import { StoryButton } from '../../../../components/listing/story-button';
import { FollowButton } from '../../../../components/store/follow-button';
import { StoreBox } from '../../../../components/store/store-box';
import { AdArea, AdPopupArea, AdRails } from '../../../../components/ads/ad-area';
import { ClassifiedDetail } from '../../../../components/detail/classified-detail';
import { ListingBar } from '../../../../components/detail/listing-bar';
import { MessageJump } from '../../../../components/detail/message-jump';
import { LoanCalculator } from '../../../../components/detail/loan-calculator';
import { RunningCost } from '../../../../components/detail/running-cost';
import { PriceInsight } from '../../../../components/detail/price-insight';
import { isDigitalKey } from '../../../../lib/ads';
import { loadPageAds } from '../../../../server/ads';
import { loadStoreCoupons } from '../../../../server/coupons';
import { loadStoreMultiBuys } from '../../../../server/multi-buy';
import { serverEnv } from '../../../../env';
import { getPathname, Link } from '../../../../i18n/navigation';
import {
  alternateLanguages,
  canSafePay,
  listingJsonLd,
  metaDescription,
  serializeJsonLd,
} from '../../../../lib/listing-seo';
import { checkoutFulfillments } from '../../../../lib/orders';
import { gameOfListing } from '../../../../lib/game-detail';
import { askState, questionCursor } from '../../../../lib/questions';
import { posterStyle, type GameTile } from '../../../../lib/games';
import { indexHref } from '../../../../lib/property-index';
import { usesProductCard } from '../../../../lib/product-card';
import { loadCartCount } from '../../../../server/cart';
import { pageContext } from '../../../../server/context';
import {
  loadFavoriteIds,
  loadListingNote,
  loadPriceInsight,
  loadPublicListing,
  loadSellerListings,
  loadSimilar,
  loadSimilarGame,
} from '../../../../server/listings';
import { cachedPublic, PUBLIC_TTL } from '../../../../server/public-cache';
import { loadQuestions } from '../../../../server/questions';
import { loadListingReviews, loadSellerReviews } from '../../../../server/reviews';
import { categoryPathname } from '../../../../server/search-pages';
import { currentUser } from '../../../../server/session';
import { shareImage } from '../../../../server/share-image';
import { loadFollowing, loadPublicStore } from '../../../../server/stores';
import { StandingNote } from '../../../../components/standing';
import { isBlocked } from '../../../../lib/standing';
import { ViewingPicker } from '../../../../components/viewings/viewing-picker';
import { ViewingTicket } from '../../../../components/viewings/viewing-ticket';
import { storyPath } from '../../../../lib/story-card';
import { hasViewings, pickerDays } from '../../../../lib/viewings';
import { loadListingViewing, loadOpenViewings } from '../../../../server/viewings';
import { PhishingNotice } from '../../../../components/phishing-notice';
import { AcceptFavoriteOffer } from '../../../../components/favorite-offer/accept-favorite-offer';
import { FavoriteOfferCard } from '../../../../components/favorite-offer/favorite-offer-card';
import { loadFavoriteOffer } from '../../../../server/favorite-offers';

const listingHref = (slug: string) => ({ pathname: '/listing/[slug]' as const, params: { slug } });

async function load(param: string) {
  const id = listingIdFromParam(param);
  return id ? loadPublicListing(id) : null;
}

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/listing/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const listing = await load(slug);
  if (!listing) return {};
  const { market, locale, config } = await pageContext();
  const base = serverEnv().siteUrls[market];
  const canonicalSlug = listingSlugParam(listing.slug, listing.id);
  const path = (l: Locale) => getPathname({ href: listingHref(canonicalSlug), locale: l });
  const url = `${base}${path(locale)}`;
  const description = metaDescription(listing.description);
  const image = listing.photos[0];
  return {
    title: listing.title,
    description,
    alternates: {
      canonical: url,
      languages: alternateLanguages(base, config.defaultLocale, path),
    },
    openGraph: {
      type: 'website',
      url,
      title: listing.title,
      description,
      locale,
      ...(image
        ? { images: [{ url: image.large, width: image.width, height: image.height }] }
        : { images: [shareImage(market, locale, { kind: 'home' })] }),
    },
  };
}

/**
 * İlan sayfası (SSR): galeri, bilgiler, satıcı, yaklaşık konum, benzer ilanlar; favori, paylaş,
 * şikâyet. "Güvenli Öde ile Satın Al" yalnızca aynı markette ve ödeme altyapısı açıkken.
 */
export default async function ListingPage({
  params,
  searchParams,
}: PageProps<'/[locale]/listing/[slug]'>) {
  const { slug } = await params;
  const listing = await load(slug);
  if (!listing) notFound();
  const { market, locale, config, date } = await pageContext();
  const canonicalSlug = listingSlugParam(listing.slug, listing.id);
  // Başlık değişince eski adres yenisine kalıcı yönlenir (tek canonical adres).
  if (slug !== canonicalSlug) {
    permanentRedirect(getPathname({ href: listingHref(canonicalSlug), locale }));
  }

  const cursor = questionCursor((await searchParams).questions);
  const t = await getTranslations('web.listingPage');
  const me = await currentUser();
  // Dijital bölümün ilanında bölümün reklam yerleri (ADR-0059).
  const digital = listing.category.path.some((node) =>
    isDigitalKey(node.key, config.ads.digitalRoot),
  );
  // İkinci el ve modada ürün sayfası (giydirme c): dünyanın şablonu yapılandırmadan.
  const product = usesProductCard(listing.category.path[0]?.key);
  const tProduct = await getTranslations('web.product');
  const tOutfits = await getTranslations('web.outfits');
  const tQuestions = await getTranslations('web.questions');
  const tIndex = await getTranslations('web.propertyIndex');
  const tViewings = await getTranslations('web.viewings');
  const storeSlug = listing.seller.store?.slug;
  // Oyun ve e-pin ilanı (giydirme e3): oyunun afişi, yorumlar ve aynı oyunun ilanları.
  const listingGame = digital ? gameOfListing(listing.attributes) : null;
  // Tablo sütunu olan kökte (vasıta, emlak, yedek parça, iş makinesi) üç sütunlu düzen (b2).
  const classified = columnsForCategoryKey(listing.category.path[0]?.key ?? '').length > 0;
  const [
    similar,
    favorites,
    ads,
    others,
    store,
    following,
    cart,
    games,
    reviews,
    questionPage,
    insight,
    coupons,
    multiBuys,
  ] = await Promise.all([
    digital
      ? loadSimilarGame(
          listing.category.id,
          listing.category.path[0]?.id ?? listing.category.id,
          listingGame?.value ?? null,
          listing.id,
        )
      : loadSimilar(listing.id),
    loadFavoriteIds([listing.id]),
    loadPageAds('listing', { digital, categoryId: listing.category.id }),
    product
      ? loadSellerListings(listing.seller.id, listing.id, listing.category.path[0]!)
      : Promise.resolve([]),
    storeSlug ? loadPublicStore(storeSlug) : null,
    loadFollowing(
      storeSlug ? { kind: 'store', slug: storeSlug } : { kind: 'seller', id: listing.seller.id },
    ),
    loadCartCount(),
    listingGame
      ? cachedPublic<{ items: readonly GameTile[] }>('/v1/games', PUBLIC_TTL.discovery)
      : null,
    digital
      ? loadSellerReviews(listing.seller.id, undefined, undefined)
      : product
        ? loadListingReviews(listing.seller.id, listing.id)
        : null,
    loadQuestions(listing.id, cursor),
    classified && listing.price && listing.status === 'ACTIVE'
      ? loadPriceInsight(listing.id)
      : null,
    storeSlug ? loadStoreCoupons(storeSlug) : [],
    storeSlug ? loadStoreMultiBuys(storeSlug) : [],
  ]);
  const loan = loanKind(
    config.loan,
    listing.category.path.map((node) => node.key),
  );
  // Aracın aylık masrafı (ADR-0147): yakıtı ve yılı yazılı otomobilde.
  const running =
    classified && listing.price && listing.status === 'ACTIVE'
      ? runningCostCar(config.runningCost, {
          categoryKeys: listing.category.path.map((node) => node.key),
          priceMinor: listing.price.amountMinor,
          year: new Date().getFullYear(),
          attributes: Object.fromEntries(listing.attributes.map((a) => [a.key, a.value])),
        })
      : null;
  const game = listingGame && {
    imageUrl: null,
    ...listingGame,
    ...(games?.ok ? games.data.items.find((item) => item.value === listingGame.value) : undefined),
  };
  const similarFavorites = await loadFavoriteIds([...similar, ...others].map((c) => c.id));
  const isOwner = me?.id === listing.seller.id;
  // Favorileyene özel fiyat (ADR-0130): yalnızca ilanı favorisine eklemiş alıcıya sorulur.
  const [favoriteOffer, note] = favorites.has(listing.id)
    ? await Promise.all([
        listing.status === 'ACTIVE' ? loadFavoriteOffer(listing.id) : null,
        loadListingNote(listing.id),
      ])
    : [null, null];
  // Gezme randevusu (ADR-0149): emlakta satıcının açtığı saatler ya da alıcının randevusu.
  const visitable =
    listing.status === 'ACTIVE' &&
    hasViewings(
      config.viewings,
      listing.category.path.map((node) => node.key),
    );
  const [openViewings, myViewing] =
    visitable && !isOwner && (!me || me.market === market)
      ? await Promise.all([
          loadOpenViewings(listing.id),
          me ? loadListingViewing(listing.id) : null,
        ])
      : [null, null];
  const base = serverEnv().siteUrls[market];
  const url = `${base}${getPathname({ href: listingHref(canonicalSlug), locale })}`;
  const login = me
    ? undefined
    : `${getPathname({ href: '/login', locale })}?next=${encodeURIComponent(
        getPathname({ href: listingHref(canonicalSlug), locale }),
      )}`;
  // Kullanıcı başka marketteyse favori ve şikâyet kendi marketinin veritabanında yapılamaz.
  const sameMarket = !me || me.market === market;
  // Teslim şekli olmayan ilanda (iş, hizmet) Güvenli Öde düğmesi yok.
  const fulfillments = checkoutFulfillments(
    { ...listing, categoryKeys: listing.category.path.map((p) => p.key) },
    config,
  );
  const purchasable = fulfillments.length > 0;
  // Araç ve emlakta kapora (Faz 8h): düğme "Kapora öde", tutarı ilanda.
  const deposit = fulfillments.includes('DEPOSIT') ? listing.deposit : null;
  // Mağaza stoğu (giydirme d3) ya da dijital stok (e3) bitti: ilan durur, satın alma düğmesi yok.
  const soldOut =
    listing.status === 'ACTIVE' && (listing.stock?.max === 0 || listing.digitalStock === 0);
  // Tatildeki satıcı (ADR-0136): ilan durur, dönünceye kadar satın alınamaz.
  const awayUntil = listing.status === 'ACTIVE' ? (listing.awayUntil ?? null) : null;
  const safePay =
    purchasable &&
    !soldOut &&
    awayUntil === null &&
    canSafePay({
      safePayment: listing.safePayment,
      status: listing.status,
      paymentsEnabled: config.payments.enabled,
      listingMarket: market,
      viewerMarket: me?.market ?? market,
      isOwner,
    });
  const point = listing.location?.approximate;
  // Konut ilanından il ya da ilçenin emlak endeksine (ADR-0132).
  const indexPlaces =
    config.priceInsight.propertyIndex.enabled &&
    isPropertyIndexCategory(listing.category.path.at(-1)?.key) &&
    listing.location?.path.length
      ? listing.location.path.slice(0, 2)
      : null;
  const mapStyle = serverEnv().mapStyleUrl;
  // Yaptırım altındaki hesapta kapalı işlemler (Faz 7h): düğme yerine kısa açıklama.
  const closed = {
    buy: isBlocked(me?.status, 'buy'),
    contact: isBlocked(me?.status, 'startConversation'),
    favorite: isBlocked(me?.status, 'favorite'),
    report: isBlocked(me?.status, 'report'),
  };
  // Mağaza giysisinden kombine geçiş (ADR-0145); yalnızca sepete eklenebilen üründe.
  const outfit =
    listing.cartable && safePay && !closed.buy
      ? outfitPlace(listing.category.path.map(({ key }) => key))
      : null;

  // Soru-Cevap (giydirme e3): dijital ilanda sekme, diğerlerinde kendi bölümü.
  const questions = questionPage && {
    count: questionPage.count,
    content: (
      <Questions
        page={questionPage}
        listing={{ id: listing.id, slugParam: canonicalSlug }}
        ask={askState({
          signedIn: me !== null,
          sameMarket,
          isOwner,
          active: listing.status === 'ACTIVE',
          blocked: closed.contact,
        })}
        isOwner={isOwner}
        canAnswer={!closed.contact}
        canReport={me !== null && sameMarket && !closed.report}
        loginHref={login}
        limits={config.questions}
        date={date}
      />
    ),
  };

  // Sepete Ekle (giydirme d2): yalnızca mağaza ürününde; satın alma koşulları "Satın Al" ile aynı.
  const addToCart = (compact?: 'sticky' | 'bar') =>
    listing.cartable && safePay && !closed.buy ? (
      <AddToCart
        listingId={listing.id}
        photo={listing.photos[0]?.thumb ?? null}
        initial={cart.refs.filter((ref) => ref.startsWith(listing.id))}
        maxQuantity={listing.stock?.max ?? 1}
        {...(compact && { compact })}
      />
    ) : null;

  // Satın alma bağlantısı: seçenekli üründe (ADR-0138) önce beden ve renk seçilir.
  const buyLink = (testId: string, className: string, label: ReactNode) =>
    listing.variants ? (
      <VariantBuy listingId={listing.id} className={className} testId={testId}>
        {label}
      </VariantBuy>
    ) : (
      <Link
        href={{ pathname: '/buy/[listingId]', params: { listingId: listing.id } }}
        className={className}
        data-testid={testId}
      >
        {label}
      </Link>
    );

  const safePayLink = buyLink(
    'safe-pay',
    buttonVariants({ variant: 'trust', size: 'lg' }),
    deposit
      ? t('depositPay', { amount: formatMoney(deposit, locale) })
      : product
        ? tProduct('buy')
        : t('safePay'),
  );

  const actions = (
    <Card className="flex flex-col gap-3" data-testid="listing-actions">
      {listing.variants && listing.status === 'ACTIVE' ? <VariantPicker /> : null}
      {/* Seçenekli üründe kalan adet seçilen bedene göre seçicide yazar; hepsi bittiyse burada. */}
      {listing.stock &&
      !(listing.variants && listing.stock.max > 0) &&
      listing.stock.left !== null &&
      listing.status === 'ACTIVE' ? (
        <StockNote left={listing.stock.left} />
      ) : null}
      {favoriteOffer && !awayUntil && !closed.contact && !closed.buy ? (
        <div id="favorite-offer" className="scroll-mt-24" data-testid="favorite-offer">
          <FavoriteOfferCard
            amount={favoriteOffer.amount}
            price={listing.price}
            expiresAt={favoriteOffer.expiresAt}
            locale={locale}
            timeZone={config.timeZone}
          >
            <AcceptFavoriteOffer offer={favoriteOffer} />
          </FavoriteOfferCard>
        </div>
      ) : null}
      {awayUntil && !isOwner ? <AwayNote kind="listing" until={date(awayUntil)} /> : null}
      {safePay && closed.buy ? <StandingNote testId="safe-pay-closed" /> : null}
      {safePay && !closed.buy && !deposit && listing.price ? (
        <ProductCoupons coupons={coupons} price={listing.price} />
      ) : null}
      {storeSlug && listing.cartable && safePay && !closed.buy ? (
        <ProductMultiBuys
          multiBuys={multiBuys}
          categoryKeys={listing.category.path.map((node) => node.key)}
          listingId={listing.id}
          storeSlug={storeSlug}
        />
      ) : null}
      {addToCart()}
      {safePay && !closed.buy ? safePayLink : null}
      {outfit ? (
        <Link
          href={{ pathname: '/outfit', query: { for: outfit.style, [outfit.slot]: listing.id } }}
          prefetch={false}
          className={buttonVariants({ variant: 'secondary' })}
          data-testid="outfit-link"
        >
          {tOutfits('match')}
        </Link>
      ) : null}
      {product &&
      !isOwner &&
      sameMarket &&
      listing.status === 'ACTIVE' &&
      !soldOut &&
      !awayUntil &&
      listing.price &&
      !closed.contact ? (
        <MakeOffer listingId={listing.id} currency={listing.price.currency} loginHref={login} />
      ) : null}
      {/* Takas masası (ADR-0148): takasa açık ilana kendi ilanını önerir. */}
      {listing.swap &&
      !isOwner &&
      sameMarket &&
      listing.status === 'ACTIVE' &&
      !soldOut &&
      !awayUntil &&
      listing.price &&
      !closed.contact ? (
        <Link
          href={{ pathname: '/swap/[listingId]', params: { listingId: listing.id } }}
          prefetch={false}
          className={buttonVariants({ variant: 'secondary' })}
          data-testid="swap-link"
        >
          {t('swapOffer')}
        </Link>
      ) : null}
      {safePay && deposit ? (
        <p className="text-xs text-muted-foreground" data-testid="deposit-note">
          {t('depositNote')}
        </p>
      ) : null}
      {listing.safePayment && !safePay && !isOwner && !soldOut && !awayUntil ? (
        <p className="text-xs text-muted-foreground" data-testid="safe-pay-unavailable">
          {config.payments.enabled && purchasable ? t('safePayOtherMarket') : t('safePaySoon')}
        </p>
      ) : null}
      {!isOwner && listing.status === 'ACTIVE' ? (
        closed.contact ? (
          safePay && closed.buy ? null : (
            <StandingNote testId="contact-closed" />
          )
        ) : (
          <ContactSeller
            listingId={listing.id}
            facts={chatFacts(listing)}
            locale={locale}
            loginHref={login}
          />
        )
      ) : null}
      {openViewings && myViewing ? (
        <ViewingTicket
          viewing={myViewing}
          slotMinutes={openViewings.slotMinutes}
          locale={locale}
          timeZone={config.timeZone}
          compact
        />
      ) : openViewings && openViewings.slots.length > 0 && !closed.contact ? (
        <ViewingPicker
          days={pickerDays(openViewings.slots, config.timeZone, locale)}
          loginHref={login}
        />
      ) : null}
      {!isOwner ? <PhishingNotice /> : null}
      {isOwner && visitable ? (
        <Link
          href={{ pathname: '/account/listings/[id]/viewings', params: { id: listing.id } }}
          className={buttonVariants({ variant: 'trust' })}
          data-testid="owner-viewings"
        >
          {tViewings('link')}
        </Link>
      ) : null}
      {isOwner ? (
        <Link
          href={{ pathname: '/post-listing/[id]', params: { id: listing.id } }}
          className={buttonVariants({ variant: 'outline' })}
          data-testid="owner-edit"
        >
          {t('edit')}
        </Link>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {!isOwner && sameMarket && !closed.favorite ? (
          <FavoriteButton
            // Not yazınca ilan favoriye eklenir: sayfa yenilenince kalp yeni haliyle çizilir.
            key={String(favorites.has(listing.id))}
            listingId={listing.id}
            initial={favorites.has(listing.id)}
            loginHref={login}
          />
        ) : null}
        <ShareButton url={url} title={listing.title} />
        {listing.status === 'ACTIVE' ? (
          <StoryButton
            image={storyPath(locale, listing.id)}
            fileName={`argus-${listing.number ?? listing.slug}.png`}
            url={url}
            title={listing.title}
          />
        ) : null}
      </div>
      {me && !isOwner && sameMarket && !closed.favorite ? (
        <ListingNote
          key={`note-${favorites.has(listing.id)}`}
          listingId={listing.id}
          favorite={favorites.has(listing.id)}
          initial={note}
        />
      ) : null}
      {listing.publishedAt ? (
        <p className="text-xs text-muted-foreground">
          {t('published', { date: date(listing.publishedAt) })}
        </p>
      ) : null}
      {!isOwner && sameMarket && !closed.report ? (
        <div className="self-start">
          <ReportDialog listingId={listing.id} loginHref={login} />
        </div>
      ) : null}
      {!isOwner ? (
        // DSA md. 16: giriş gerektirmeyen yasa dışı içerik bildirimi (Faz 7h).
        <Link
          href={{ pathname: '/report-illegal-content', query: { listing: listing.id } }}
          className="self-start text-xs text-muted-foreground underline-offset-4 hover:underline"
          data-testid="dsa-link"
        >
          {t('reportIllegal')}
        </Link>
      ) : null}
    </Card>
  );
  const canContact = !isOwner && listing.status === 'ACTIVE' && !closed.contact;
  // Telefonda alttaki işlem çubuğu: fiyat ve eylemler uzun bilgi tablosunun altında kalmaz.
  const barBuy =
    safePay && !closed.buy && !deposit
      ? buyLink('bar-buy', buttonVariants({ variant: 'trust' }), tProduct('buy'))
      : null;
  const barCart = addToCart('bar');
  const actionBar =
    canContact || barBuy ? (
      <ListingBar
        price={
          listing.price ? (
            <VariantPrice locale={locale}>{formatPrice(listing.price, locale)}</VariantPrice>
          ) : null
        }
      >
        {barCart}
        {canContact && !barCart ? (
          login ? (
            <a
              href={login}
              className={buttonVariants({ variant: barBuy ? 'outline' : 'default' })}
              data-testid="bar-message"
            >
              {t('bar.message')}
            </a>
          ) : (
            <MessageJump
              label={t('bar.message')}
              className={buttonVariants({ variant: barBuy ? 'outline' : 'default' })}
            />
          )
        ) : null}
        {barBuy}
      </ListingBar>
    ) : null;
  // Etkin mağazanın ilanında satıcı kartı yerine mağaza kutusu (giydirme d1; her dünyada).
  const storeBox = store ? (
    <StoreBox
      store={store}
      following={following}
      loginHref={login}
      readOnly={isOwner || !sameMarket}
      askHref={canContact ? (login ?? '#contact-text') : undefined}
    />
  ) : null;
  const seller = storeBox ?? (
    <SellerCard
      seller={listing.seller}
      date={date}
      follow={
        isOwner || !sameMarket || listing.seller.store ? null : (
          <FollowButton
            target={{ kind: 'seller', id: listing.seller.id }}
            name={listing.seller.displayName}
            initial={following}
            loginHref={login}
          />
        )
      }
    />
  );
  const mapNode =
    point && mapStyle ? (
      <ListingMap lat={point.lat} lng={point.lng} styleUrl={mapStyle} label={t('mapLabel')} />
    ) : null;
  const favoriteAction = (card: { readonly id: string }) =>
    sameMarket && !closed.favorite ? (
      <FavoriteButton
        listingId={card.id}
        initial={similarFavorites.has(card.id)}
        loginHref={login}
      />
    ) : null;

  // Oyun ilanında sekmelerin altında, yan sütunun yanında durur; öbürlerinde düzenin altındadır.
  const similarSection =
    similar.length > 0 ? (
      <section aria-labelledby="similar" className="flex flex-col gap-3">
        <h2 id="similar" className="text-xl font-bold">
          {product ? tProduct('similar') : t('similar')}
        </h2>
        <CardGrid testId="similar-listings">
          {similar.map((card) => (
            <li key={card.id}>
              {digital ? (
                <GameCard card={card} locale={locale} action={favoriteAction(card)} />
              ) : product ? (
                <ProductCard card={card} locale={locale} action={favoriteAction(card)} />
              ) : (
                <ListingCard card={card} locale={locale} action={favoriteAction(card)} />
              )}
            </li>
          ))}
        </CardGrid>
      </section>
    ) : null;

  const reviewsTarget: ReviewsTarget = storeSlug
    ? { pathname: '/store/[slug]', params: { slug: storeSlug } }
    : { pathname: '/user/[id]', params: { id: listing.seller.id } };

  // Soru-Cevap bölümü: düzende galerinin altındaki sütunda durur (dijital ilanda sekmedir).
  const questionSection =
    questions && !digital ? (
      <section
        id="tab-questions"
        aria-labelledby="questions-title"
        className="flex scroll-mt-24 flex-col gap-3 print:hidden"
      >
        <h2 id="questions-title" className="text-xl font-bold">
          {tQuestions('title')}
        </h2>
        <Card>{questions.content}</Card>
      </section>
    ) : null;

  const body = (
    <div
      className={`mx-auto flex ${classified || product || digital ? 'max-w-7xl' : 'max-w-6xl'} flex-col gap-8 px-4 py-8`}
    >
      <script
        type="application/ld+json"
        // Kaçışlı JSON: ilan metni betik bloğunu kapatamaz.
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(listingJsonLd(listing, listing.photos, url)),
        }}
      />
      {listing.status === 'ACTIVE' || listing.status === 'SOLD' ? (
        <RecentlyViewedTracker
          market={market}
          card={{
            id: listing.id,
            slug: listing.slug,
            title: listing.title,
            status: listing.status,
            price: listing.price,
            cover: listing.photos[0]?.thumb ?? null,
            place: (listing.location?.path ?? [])
              .slice(-2)
              .reverse()
              .map((p) => p.name),
            safePayment: listing.safePayment,
            publishedAt: listing.publishedAt,
            hasVideo: listing.video !== null,
          }}
        />
      ) : null}
      <nav aria-label={t('breadcrumb')} className="text-sm text-muted-foreground">
        <ol className="flex flex-wrap gap-1">
          {listing.category.path.map((category, index) => (
            <li key={category.id} className="flex gap-1">
              {index > 0 ? <span aria-hidden>›</span> : null}
              <Link
                href={{
                  pathname: '/[...path]',
                  params: { path: listing.category.path.slice(0, index + 1).map((c) => c.slug) },
                }}
                className="hover:underline"
              >
                {category.name}
              </Link>
            </li>
          ))}
        </ol>
      </nav>

      {listing.status === 'SOLD' ? (
        <Alert tone="warning" data-testid="sold-banner">
          {t('sold')}
        </Alert>
      ) : null}

      {digital ? (
        <GameDetail
          listing={listing}
          game={game}
          gameHref={
            game &&
            categoryPathname(locale, [...listing.category.path.map((c) => c.slug), game.value])
          }
          locale={locale}
          date={date}
          gallery={
            <ListingGallery
              listingId={listing.id}
              photos={listing.photos}
              video={listing.video}
              title={listing.title}
            />
          }
          actions={actions}
          seller={seller}
          reviews={
            reviews ? (
              <SellerReviews
                page={reviews}
                target={reviewsTarget}
                baseQuery={storeSlug ? { tab: 'reviews' } : {}}
                rating={undefined}
                minCount={getMarketConfig(market).reviews.minCount}
                canReport={me !== null}
                date={date}
              />
            ) : null
          }
          questions={questions}
          similar={similarSection}
          aside={<AdArea ads={ads} slot="LISTING_SIDE" />}
          summaryAction={
            safePay && !closed.buy
              ? buyLink(
                  'sticky-buy',
                  buttonVariants({ variant: 'trust', size: 'sm' }),
                  tProduct('buy'),
                )
              : null
          }
        />
      ) : classified ? (
        <ClassifiedDetail
          questions={questionSection}
          insight={
            insight || indexPlaces ? (
              <div className="flex flex-col gap-2">
                {insight ? (
                  <PriceInsight insight={insight} limits={config.priceInsight} locale={locale} />
                ) : null}
                {indexPlaces ? (
                  <Link
                    href={indexHref(indexPlaces.map((place) => slugify(place.name)))}
                    prefetch={false}
                    className="self-start text-sm font-semibold text-primary hover:underline print:hidden"
                    data-testid="listing-index-link"
                  >
                    {tIndex('fromListing', { place: indexPlaces.at(-1)!.name })}
                  </Link>
                ) : null}
              </div>
            ) : null
          }
          loan={
            loan && listing.price && listing.status === 'ACTIVE' ? (
              <div className="flex flex-wrap gap-2">
                <LoanCalculator
                  price={listing.price}
                  kind={loan}
                  product={config.loan[loan]}
                  rateUnit={config.loan.rateUnit}
                  locale={locale}
                />
                {running ? (
                  <RunningCost
                    car={running}
                    config={config.runningCost}
                    loan={config.loan}
                    currency={listing.price.currency}
                    locale={locale}
                  />
                ) : null}
              </div>
            ) : null
          }
          listing={listing}
          locale={locale}
          timeZone={config.timeZone}
          date={date}
          gallery={
            <ListingGallery
              listingId={listing.id}
              photos={listing.photos}
              video={listing.video}
              title={listing.title}
            />
          }
          actions={actions}
          seller={seller}
          map={
            mapNode ? (
              <div className="flex flex-col gap-2">
                {mapNode}
                <p className="text-xs text-muted-foreground">{t('approximate')}</p>
              </div>
            ) : null
          }
          aside={<AdArea ads={ads} slot="LISTING_SIDE" />}
        />
      ) : product ? (
        <ProductDetail
          reviews={
            reviews ? (
              <ProductReviews
                page={reviews}
                target={reviewsTarget}
                baseQuery={storeSlug ? { tab: 'reviews' } : {}}
                canReport={me !== null && !isOwner}
                date={date}
              />
            ) : null
          }
          questions={questionSection}
          listing={listing}
          locale={locale}
          date={date}
          gallery={
            <ListingGallery
              listingId={listing.id}
              photos={listing.photos}
              video={listing.video}
              title={listing.title}
              counter
            />
          }
          actions={actions}
          seller={seller}
          store={storeBox}
          summaryAction={
            safePay && !closed.buy ? (
              <div className="flex shrink-0 items-center gap-2">
                {addToCart('sticky')}
                {buyLink(
                  'sticky-buy',
                  buttonVariants({ variant: 'trust', size: 'sm' }),
                  tProduct('buy'),
                )}
              </div>
            ) : null
          }
          map={
            mapNode ? (
              <div className="flex flex-col gap-2">
                {mapNode}
                <p className="text-xs text-muted-foreground">{t('approximate')}</p>
              </div>
            ) : null
          }
          aside={<AdArea ads={ads} slot="LISTING_SIDE" />}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <ListingPreview
            listing={listing}
            photos={listing.photos}
            date={date}
            page
            media={
              <ListingGallery
                listingId={listing.id}
                photos={listing.photos}
                video={listing.video}
                title={listing.title}
              />
            }
          />
          <aside className="flex flex-col gap-4">
            {actions}
            {seller}
            {mapNode ? (
              <Card className="flex flex-col gap-2 p-3">
                {mapNode}
                <p className="text-xs text-muted-foreground">{t('approximate')}</p>
              </Card>
            ) : null}
            <AdArea ads={ads} slot="LISTING_SIDE" />
          </aside>
        </div>
      )}

      {!digital && !classified && !product ? questionSection : null}

      {digital ? null : similarSection}

      {others.length > 0 ? (
        <section aria-labelledby="seller-others" className="flex flex-col gap-3">
          <h2 id="seller-others" className="text-xl font-bold">
            {tProduct('sellerOthers')}
          </h2>
          <CardGrid testId="seller-others">
            {others.map((card) => (
              <li key={card.id}>
                <ProductCard card={card} locale={locale} action={favoriteAction(card)} />
              </li>
            ))}
          </CardGrid>
        </section>
      ) : null}
    </div>
  );
  const page = listing.variants ? (
    <VariantProvider view={listing.variants}>{body}</VariantProvider>
  ) : (
    body
  );
  if (digital) {
    // Oyun dünyasının koyu teması ve oyunun ortam ışığı (giydirme e3).
    const ambient = { '--ambient-hue': posterStyle(game?.value ?? 'other').vars['--gp-hue'] };
    return (
      <div
        data-theme="dark"
        data-world="games"
        className="min-h-full bg-transparent"
        style={ambient as CSSProperties}
      >
        {isOwner ? null : <ListingViewBeacon listingId={listing.id} />}
        <TiltArea className="games-world">
          <AdRails ads={ads} place="digital">
            {page}
          </AdRails>
        </TiltArea>
        <AdPopupArea ads={ads} />
        {actionBar}
      </div>
    );
  }
  return (
    <>
      {isOwner ? null : <ListingViewBeacon listingId={listing.id} />}
      {page}
      <AdPopupArea ads={ads} />
      {actionBar}
    </>
  );
}
