import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { stableId } from '../catalog/seed/stable-id.js';
import type { Database } from '../infra/database-router.js';
import type { DemoLocale } from './demo-content.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** İki örnek alım ilanının yazılışı arasında bu kadar saat var. */
const STEP_HOURS = 11;
/** Bitmesine bundan az kalan örnek alım ilanı yeni yazılmış gibi yenilenir. */
const REFRESH_DAYS = 5;

export interface DemoRequest {
  /** Alt kategorisi olmayan kategori. */
  readonly category: string;
  readonly text: Readonly<Record<DemoLocale, readonly [title: string, description: string]>>;
  /** Ana birim (₺ ya da €); yoksa teklife açık. */
  readonly budget?: Readonly<Record<Market, number>>;
  /** İl / област adı; yoksa her yer. */
  readonly place?: Readonly<Record<Market, string>>;
  /** Gelen öneri sayısı (kategoride o kadar satıcı varsa). */
  readonly offers: number;
}

/** Yeniden eskiye. */
export const DEMO_REQUESTS: readonly DemoRequest[] = [
  {
    category: 'secondHand.electronics.phones',
    text: {
      tr: [
        'iPhone 13 ya da 14, 128 GB',
        'Pil sağlığı %85 üstü, ekranı orijinal olsun. Kutusu şart değil.',
      ],
      bg: [
        'iPhone 13 или 14, 128 GB',
        'Батерия над 85%, оригинален дисплей. Кутията не е задължителна.',
      ],
    },
    budget: { TR: 28_000, BG: 420 },
    offers: 4,
  },
  {
    category: 'vehicles.cars',
    text: {
      tr: [
        'Otomatik, dizel, ilk sahibinden aile arabası',
        '2017 ve sonrası, 150 bin km altı. Ağır hasar kaydı olmasın.',
      ],
      bg: ['Семеен автомобил, дизел, автоматик', 'След 2017 г., под 150 000 км, без тежки удари.'],
    },
    budget: { TR: 1_150_000, BG: 14_500 },
    place: { TR: 'İstanbul', BG: 'Пловдив' },
    offers: 6,
  },
  {
    category: 'secondHand.home.furniture',
    text: {
      tr: [
        'Küçük salona iki kişilik koltuk',
        'Eni 170 cm geçmesin. Gri ya da krem, kumaşı temiz olsun.',
      ],
      bg: ['Двуместен диван за малък хол', 'До 170 см ширина, сив или кремав, с чиста тапицерия.'],
    },
    budget: { TR: 9_000, BG: 180 },
    place: { TR: 'Ankara', BG: 'Варна' },
    offers: 2,
  },
  {
    category: 'digital.gameAccount',
    text: {
      tr: [
        'Elmas ve üstü rütbede oyun hesabı',
        'İlk e-postası değiştirilebilir olsun, ceza geçmişi olmasın.',
      ],
      bg: [
        'Игрови акаунт с ранг диамант или по-висок',
        'С възможност за смяна на имейла и без наказания.',
      ],
    },
    budget: { TR: 3_500, BG: 70 },
    offers: 3,
  },
  {
    category: 'fashion.kids.baby.strollers',
    text: {
      tr: ['Kabin boy bebek arabası', 'Tek elle kapansın, yağmurluğu yanında olsun.'],
      bg: ['Лека бебешка количка за самолет', 'Да се сгъва с една ръка и да е с дъждобран.'],
    },
    budget: { TR: 4_500, BG: 90 },
    offers: 1,
  },
  {
    category: 'vehicles.motorcycles',
    text: {
      tr: [
        'Şehir içi için 125 cc scooter',
        'Az kilometreli, bakımları yapılmış. Arka çantası varsa daha iyi.',
      ],
      bg: ['Скутер 125 куб. см за града', 'С малък пробег и редовна поддръжка. Куфарът е плюс.'],
    },
    budget: { TR: 110_000, BG: 1_900 },
    place: { TR: 'İzmir', BG: 'Бургас' },
    offers: 3,
  },
  {
    category: 'secondHand.electronics.consoles',
    text: {
      tr: ['İki kollu oyun konsolu', 'Disk sürücülü model arıyorum, garantisi sürüyorsa tercihim.'],
      bg: [
        'Конзола с два контролера',
        'Търся модел с дисково устройство, за предпочитане в гаранция.',
      ],
    },
    budget: { TR: 19_000, BG: 330 },
    offers: 2,
  },
  {
    category: 'secondHand.hobby.instruments',
    text: {
      tr: ['Yeni başlayana klasik gitar', 'Akordu tutsun yeter, küçük çizik önemli değil.'],
      bg: [
        'Класическа китара за начинаещ',
        'Важно е да държи строй; малките драскотини не пречат.',
      ],
    },
    budget: { TR: 2_500, BG: 60 },
    offers: 1,
  },
  {
    category: 'fashion.men.outerwear.coats',
    text: {
      tr: ['Kışlık mont, L beden', 'Su geçirmeyen, kapüşonlu, koyu renk.'],
      bg: ['Зимно яке, размер L', 'Водоустойчиво, с качулка, в тъмен цвят.'],
    },
    budget: { TR: 2_200, BG: 55 },
    offers: 2,
  },
  {
    category: 'secondHand.electronics.computers',
    text: {
      tr: [
        'Mimarlık öğrencisine dizüstü',
        '16 GB bellek ve ayrı ekran kartı olsun, ekranı 15 inç.',
      ],
      bg: ['Лаптоп за студент по архитектура', '16 GB памет, отделна видеокарта и 15-инчов екран.'],
    },
    budget: { TR: 32_000, BG: 600 },
    offers: 3,
  },
  {
    category: 'secondHand.hobby.books',
    text: {
      tr: [
        'Üniversite sınavına hazırlık kitapları',
        'Çözülmemiş ya da kurşun kalemle çözülmüş olabilir. Toplu alırım.',
      ],
      bg: [
        'Помагала за кандидатстудентски изпити',
        'Непопълнени или попълнени с молив. Мога да взема всички.',
      ],
    },
    offers: 0,
  },
  {
    category: 'vehicles.caravans',
    text: {
      tr: [
        'Dört kişilik çekme karavan',
        'Mutfağı çalışsın, tentesi olsun. Yerinde görmeye gelirim.',
      ],
      bg: ['Каравана за четирима', 'С работеща кухня и тента. Мога да дойда на оглед.'],
    },
    budget: { TR: 650_000, BG: 9_000 },
    place: { TR: 'Antalya', BG: 'Варна' },
    offers: 1,
  },
  {
    category: 'fashion.bags.accessories.watches',
    text: {
      tr: ['Hediye için deri kayışlı saat', 'Kadranı sade, kutusu olan bir model.'],
      bg: ['Часовник с кожена каишка за подарък', 'С изчистен циферблат и с кутия.'],
    },
    budget: { TR: 3_000, BG: 75 },
    offers: 2,
  },
  {
    category: 'secondHand.home.appliances',
    text: {
      tr: ['Öğrenci evine çamaşır makinesi', 'Çalışır durumda, 7 kg ve üstü. Kendim alırım.'],
      bg: ['Пералня за студентска квартира', 'Работеща, от 7 кг нагоре. Ще я взема сам.'],
    },
    budget: { TR: 6_500, BG: 130 },
    place: { TR: 'Bursa', BG: 'Пловдив' },
    offers: 2,
  },
  {
    category: 'digital.items',
    text: {
      tr: ['Oyun içi bıçak görünümü', 'Az yıpranmış olsun, takasa da açığım.'],
      bg: ['Скин за нож в играта', 'С малко износване, възможна е и замяна.'],
    },
    offers: 4,
  },
  {
    category: 'secondHand.hobby.sports',
    text: {
      tr: [
        'Ayarlanabilir dambıl seti',
        'Toplam 40 kg civarı, sehpasıyla birlikte olursa iyi olur.',
      ],
      bg: ['Регулируеми дъмбели', 'Общо около 40 кг, по възможност с лежанка.'],
    },
    budget: { TR: 5_000, BG: 100 },
    offers: 0,
  },
  {
    category: 'fashion.women.dresses.evening',
    text: {
      tr: ['Kız kardeşimin düğününe abiye', '38 beden, zümrüt yeşili ya da lacivert, uzun.'],
      bg: [
        'Официална рокля за сватбата на сестра ми',
        'Размер 38, тъмнозелена или тъмносиня, дълга.',
      ],
    },
    budget: { TR: 2_800, BG: 70 },
    offers: 1,
  },
  {
    category: 'secondHand.electronics.cameras',
    text: {
      tr: ['Kuş fotoğrafı için uzun objektif', '400 mm ve üstü. Camında mantar ve çizik olmasın.'],
      bg: ['Телеобектив за снимане на птици', 'От 400 мм нагоре, без гъби и драскотини по лещата.'],
    },
    budget: { TR: 38_000, BG: 700 },
    offers: 2,
  },
];

/** Yayındaki örnek ilan (öneri adayı). */
export interface OfferListing {
  readonly id: string;
  readonly sellerId: string;
  readonly categoryKey: string;
  readonly priceMinor: bigint;
}

/** Bütçeyi en çok bu kadar aşan ilan önerilir. */
const STRETCH = 1.15;

/** Öneriler: aynı kategoriden, satıcı başına bir ilan, bütçeye uyan. */
export function demoOffers(
  request: Pick<DemoRequest, 'category' | 'budget' | 'offers'>,
  market: Market,
  buyerId: string,
  listings: readonly OfferListing[],
): readonly OfferListing[] {
  const limit = request.budget ? request.budget[market] * 100 * STRETCH : Infinity;
  const sellers = new Set<string>([buyerId]);
  return listings
    .filter((listing) => {
      if (listing.categoryKey !== request.category || Number(listing.priceMinor) > limit) {
        return false;
      }
      if (sellers.has(listing.sellerId)) return false;
      sellers.add(listing.sellerId);
      return true;
    })
    .slice(0, request.offers);
}

export interface DemoRequestOptions {
  readonly market: Market;
  readonly locale: DemoLocale;
  readonly categories: readonly { readonly id: string; readonly key: string }[];
  readonly places: readonly {
    readonly id: string;
    readonly level: number;
    readonly name: string;
  }[];
  readonly listings: readonly OfferListing[];
  readonly buyers: readonly string[];
  readonly now: Date;
}

/**
 * Örnek alım ilanları ve önerileri: olmayan eklenir, süresi dolmak üzere olan yenilenir; kapatılan
 * ve gizlenen olduğu gibi kalır. Eklenen sayısını döner.
 */
export async function writeDemoRequests(
  db: Pick<Database, 'buyRequest' | 'buyRequestOffer'>,
  options: DemoRequestOptions,
): Promise<number> {
  const { market, locale, now, buyers } = options;
  const { currency, buyRequests } = getMarketConfig(market);
  const categories = new Map(options.categories.map(({ id, key }) => [key, id]));
  const places = new Map(
    options.places.filter(({ level }) => level === 1).map(({ id, name }) => [name, id]),
  );
  const rows = DEMO_REQUESTS.flatMap((request, i) => {
    const categoryId = categories.get(request.category);
    const buyerId = buyers[i % buyers.length];
    if (!categoryId || !buyerId) return [];
    const [title, description] = request.text[locale];
    const createdAt = new Date(now.getTime() - (i * STEP_HOURS + 1) * HOUR);
    return [
      {
        offers: demoOffers(request, market, buyerId, options.listings),
        data: {
          id: stableId(`demo:${market}:request:${i}`),
          buyerId,
          categoryId,
          placeId: request.place ? (places.get(request.place[market]) ?? null) : null,
          title,
          description,
          locale,
          budgetMinor: request.budget ? BigInt(request.budget[market] * 100) : null,
          currency,
          createdAt,
          expiresAt: new Date(createdAt.getTime() + buyRequests.days * DAY),
        },
      },
    ];
  });
  await db.buyRequest.updateMany({
    where: {
      id: { in: rows.map(({ data }) => data.id) },
      status: 'ACTIVE',
      expiresAt: { lt: new Date(now.getTime() + REFRESH_DAYS * DAY) },
    },
    data: { createdAt: now, expiresAt: new Date(now.getTime() + buyRequests.days * DAY) },
  });
  const { count } = await db.buyRequest.createMany({
    data: rows.map(({ data }) => data),
    skipDuplicates: true,
  });
  await db.buyRequestOffer.createMany({
    data: rows.flatMap(({ data, offers }) =>
      offers.map((listing, n) => ({
        requestId: data.id,
        listingId: listing.id,
        createdAt: new Date(data.createdAt.getTime() + (n + 1) * 5 * 60_000),
      })),
    ),
    skipDuplicates: true,
  });
  return count;
}
