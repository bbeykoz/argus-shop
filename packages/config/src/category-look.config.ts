/**
 * Kategorinin görünüşü (görsel 1, ADR-0111): simge ve renk. Şeritte, karolarda ve sayfa başlarında
 * aynı kategori her yerde aynı renktedir; göz önce kategoriyi bulur. Yazı her zaman beyazdır, bu
 * yüzden renklerin beyazla kontrastı en az 4,5:1'dir (`category-look.config.test.ts`).
 */
export interface CategoryLook {
  /** `apps/web/src/components/world/glyph` içindeki simgenin adı. */
  readonly icon: string;
  readonly tint: string;
}

const RED = '#dc2626';
const ORANGE = '#c2410c';
const AMBER = '#b45309';
const GREEN = '#15803d';
const TEAL = '#0f766e';
const CYAN = '#0e7490';
const SKY = '#0369a1';
const BLUE = '#2563eb';
const INDIGO = '#4f46e5';
const VIOLET = '#7c3aed';
const PURPLE = '#9333ea';
const PINK = '#db2777';
const ROSE = '#be123c';
const SLATE = '#475569';

const LOOKS: Readonly<Record<string, CategoryLook>> = {
  vehicles: { icon: 'car', tint: ORANGE },
  'vehicles.cars': { icon: 'car', tint: ORANGE },
  'vehicles.suv': { icon: 'suv', tint: GREEN },
  'vehicles.electric': { icon: 'bolt', tint: TEAL },
  'vehicles.motorcycles': { icon: 'motorcycle', tint: RED },
  'vehicles.vans': { icon: 'van', tint: BLUE },
  'vehicles.commercial': { icon: 'truck', tint: AMBER },
  'vehicles.rental': { icon: 'key', tint: VIOLET },
  'vehicles.marine': { icon: 'boat', tint: CYAN },
  'vehicles.damaged': { icon: 'alert', tint: ROSE },
  'vehicles.caravans': { icon: 'caravan', tint: PINK },
  'vehicles.classic': { icon: 'classic', tint: PURPLE },
  'vehicles.air': { icon: 'plane', tint: SKY },
  'vehicles.atv': { icon: 'quad', tint: INDIGO },
  'vehicles.utv': { icon: 'quad', tint: SLATE },

  realEstate: { icon: 'home', tint: GREEN },
  'realEstate.housing': { icon: 'home', tint: GREEN },
  'realEstate.commercial': { icon: 'store', tint: BLUE },
  'realEstate.land': { icon: 'map', tint: AMBER },
  'realEstate.projects': { icon: 'crane', tint: ORANGE },
  'realEstate.building': { icon: 'building', tint: VIOLET },
  'realEstate.timeshare': { icon: 'calendar', tint: PINK },
  'realEstate.tourism': { icon: 'palm', tint: CYAN },

  parts: { icon: 'gear', tint: SLATE },
  machinery: { icon: 'excavator', tint: AMBER },
  services: { icon: 'wrench', tint: SKY },
  lessons: { icon: 'cap', tint: VIOLET },
  jobs: { icon: 'briefcase', tint: BLUE },
  animals: { icon: 'paw', tint: TEAL },

  fashion: { icon: 'shirt', tint: PINK },
  'fashion.women': { icon: 'dress', tint: PINK },
  'fashion.men': { icon: 'suit', tint: BLUE },
  'fashion.kids': { icon: 'stroller', tint: AMBER },
  'fashion.shoes': { icon: 'heel', tint: VIOLET },
  'fashion.bags': { icon: 'handbag', tint: ROSE },

  secondHand: { icon: 'shopping-bag', tint: CYAN },
  'secondHand.electronics': { icon: 'monitor', tint: SKY },
  'secondHand.home': { icon: 'sofa', tint: GREEN },
  'secondHand.hobby': { icon: 'ball', tint: ORANGE },

  cosmetics: { icon: 'sparkles', tint: ROSE },
  supermarket: { icon: 'basket', tint: RED },

  digital: { icon: 'gamepad', tint: PURPLE },
  'digital.epin': { icon: 'key', tint: ORANGE },
  'digital.topUp': { icon: 'bolt', tint: BLUE },
  'digital.gameAccount': { icon: 'user', tint: VIOLET },
  'digital.randomAccounts': { icon: 'dice', tint: PINK },
  'digital.items': { icon: 'sword', tint: RED },
  'digital.gameCurrency': { icon: 'coins', tint: AMBER },
  'digital.cdKey': { icon: 'disc', tint: CYAN },
  'digital.giftCards': { icon: 'gift', tint: ROSE },
  'digital.subscriptions': { icon: 'repeat', tint: GREEN },
  'digital.boosting': { icon: 'rocket', tint: INDIGO },
  'digital.socialMedia': { icon: 'heart', tint: PINK },
  'digital.software': { icon: 'code', tint: SKY },
  'digital.freelance': { icon: 'pen', tint: TEAL },
  'digital.adSales': { icon: 'megaphone', tint: PURPLE },
  'digital.other': { icon: 'grid', tint: SLATE },
};

const FALLBACK: CategoryLook = { icon: 'grid', tint: SLATE };

/**
 * Kategorinin kendi görünüşü; yoksa en yakın üst kategorininki. `icon`, panelden eklenen ve burada
 * tanımı olmayan kategorinin kendi simgesidir.
 */
export function categoryLook(key: string, icon?: string | null): CategoryLook {
  if (icon && !Object.hasOwn(LOOKS, key)) return { ...categoryLook(key), icon };
  for (let at = key; at; at = at.slice(0, Math.max(0, at.lastIndexOf('.')))) {
    if (Object.hasOwn(LOOKS, at)) return LOOKS[at]!;
  }
  return FALLBACK;
}

/** Görünüşü olan kategorilerin anahtarları (testler). */
export const CATEGORY_LOOK_KEYS: readonly string[] = Object.keys(LOOKS);
