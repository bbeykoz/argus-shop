/**
 * Arayüzde gösterilen sınırlar. Asıl denetimi API yapar; değerler API ile aynı tutulur
 * (`apps/api/src/auth/password.service.ts`, `users.service.ts`, `kyc/business.service.ts`).
 */
export const LIMITS = {
  passwordMinLength: 10,
  passwordMaxLength: 128,
  avatarMegabytes: 5,
  avatarTypes: 'image/jpeg,image/png,image/webp',
  documentMegabytes: 10,
  documentTypes: 'application/pdf,image/jpeg,image/png',
} as const;
