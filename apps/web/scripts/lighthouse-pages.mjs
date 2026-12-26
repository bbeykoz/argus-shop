/** Ölçülen adresler (ADR-0110). `listing`: o listenin ilk ilanı; adresi çalışma anında bulunur. */
export const LISTS = [
  { name: 'liste-otomobil', host: 'tr', path: '/tr/vasita/otomobil' },
  { name: 'liste-konut', host: 'tr', path: '/tr/emlak/konut' },
  { name: 'liste-moda', host: 'tr', path: '/tr/moda/kadin' },
  { name: 'liste-oyun', host: 'tr', path: '/tr/e-pin-ve-oyun/valorant' },
];

/** Erişilebilirlik (kontrast dahil) bu sayfaların tümünde denetlenir. */
export const PAGES = [
  { name: 'ana-sayfa', host: 'tr', path: '/tr' },
  { name: 'dunya-ilanlar', host: 'tr', path: '/tr/kesfet/vasita-emlak' },
  { name: 'dunya-ikinci-el', host: 'tr', path: '/tr/kesfet/ikinci-el' },
  { name: 'dunya-magazalar', host: 'tr', path: '/tr/kesfet/magazalar' },
  { name: 'dunya-oyun', host: 'tr', path: '/tr/kesfet/oyun' },
  ...LISTS,
  { name: 'ilan-otomobil', host: 'tr', listing: 'liste-otomobil' },
  { name: 'ilan-konut', host: 'tr', listing: 'liste-konut' },
  { name: 'ilan-moda', host: 'tr', listing: 'liste-moda' },
  { name: 'ilan-oyun', host: 'tr', listing: 'liste-oyun' },
  { name: 'ana-sayfa-bg', host: 'bg', path: '/bg' },
];

/** Hız yalnızca burada ölçülür: her türden bir sayfa. */
export const SPEED_PAGES = ['ana-sayfa', 'dunya-oyun', 'liste-otomobil', 'ilan-moda'];

/** Core Web Vitals hedefleri (CLAUDE.md 1.4): LCP ms, CLS birimsiz. */
export const BUDGET = { lcp: 2_500, cls: 0.1 };
