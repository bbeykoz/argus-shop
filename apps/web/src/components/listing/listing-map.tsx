'use client';

import dynamic from 'next/dynamic';

/** İlan sayfasındaki yaklaşık konum haritası: MapLibre yalnızca tarayıcıda, gerektiğinde yüklenir. */
export const ListingMap = dynamic(() => import('./place-map'), { ssr: false });
