/**
 * İstemci bileşenlerine yalnızca ihtiyaç duydukları çeviriler gider. `useTranslations` kullanan
 * her bileşenin ad alanı burada olmalıdır; eksik ad alanı ekranda ham anahtar gösterir
 * (denetimi: `client-namespaces.test.ts`).
 */
export const CLIENT_NAMESPACES = [
  'common',
  'web',
  'profile',
  'listing',
  'payment',
  'messaging',
  'notifications',
  'safety',
  'dispute',
  'review',
  'support',
  'digital',
] as const;
