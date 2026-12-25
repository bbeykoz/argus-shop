'use client';

import dynamic from 'next/dynamic';

/** Harita kitaplığı yalnızca harita görünümünde ve tarayıcıda yüklenir. */
export const SearchMap = dynamic(() => import('./map-canvas'), { ssr: false });
