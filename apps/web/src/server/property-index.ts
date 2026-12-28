import { cache } from 'react';
import { indexApiPath, type PropertyIndex } from '../lib/property-index';
import type { ApiResult } from './api';
import { cachedPublic, PUBLIC_TTL } from './public-cache';

/** Ülkenin (boş), ilin ya da ilçenin endeksi; `place`: `istanbul/kadikoy`. */
export const loadPropertyIndex = cache((place: string): Promise<ApiResult<PropertyIndex>> =>
  cachedPublic(indexApiPath(place.split('/').filter(Boolean)), PUBLIC_TTL.discovery),
);
