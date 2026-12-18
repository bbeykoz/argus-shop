/** API ile aynı sınırlar (`apps/api/src/auth/password.service.ts`); sunucu yine doğrular. */
export const LIMITS = {
  passwordMinLength: 10,
  displayNameMaxLength: 50,
  emailMaxLength: 254,
} as const;
