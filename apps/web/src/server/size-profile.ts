import { cookies } from 'next/headers';
import { cache } from 'react';
import { parseSizes, SIZE_COOKIE } from '../lib/size-profile';

/** İstekteki tarayıcının kayıtlı bedenleri (ADR-0150). */
export const loadSizes = cache(async () => parseSizes((await cookies()).get(SIZE_COOKIE)?.value));
