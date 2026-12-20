import type { MetadataRoute } from 'next';

/** Yönetim paneli arama motorlarına kapalı (ayrıca her yanıtta `X-Robots-Tag: noindex`). */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', disallow: '/' } };
}
