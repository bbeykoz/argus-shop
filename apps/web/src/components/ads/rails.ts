import type { AdRailPlace } from '../../lib/ads';

/**
 * Yan bannerların sınıfları. Tailwind sınıfları kaynakta tam yazılı olmalı; kırılma noktaları
 * `AD_RAILS` `minWidth` değerleriyle aynıdır (`2xl` = 1536 px).
 */
export const RAIL_CLASSES: Readonly<
  Record<AdRailPlace, { readonly frame: string; readonly side: string; readonly hidden: string }>
> = {
  home: {
    frame:
      'min-[1400px]:mx-auto min-[1400px]:grid min-[1400px]:max-w-[103rem] min-[1400px]:grid-cols-[160px_minmax(0,1fr)_160px] min-[1400px]:gap-2 min-[1400px]:px-4',
    side: 'hidden min-[1400px]:block',
    hidden: 'min-[1400px]:hidden',
  },
  digital: {
    frame:
      '2xl:mx-auto 2xl:grid 2xl:max-w-[96rem] 2xl:grid-cols-[160px_minmax(0,1fr)_160px] 2xl:gap-6 2xl:px-4',
    side: 'hidden 2xl:block',
    hidden: '2xl:hidden',
  },
};
