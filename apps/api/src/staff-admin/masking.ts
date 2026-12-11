/**
 * Personel ekranlarında kişisel veri en aza indirilir (KVKK/GDPR): e-posta ve telefon maskeli
 * gösterilir. Kullanıcıyı tanımak için yeterli, kopyalayıp dışarıda kullanmak için yetersiz.
 */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '***';
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const visible = local.length > 3 ? 2 : 1;
  return `${local.slice(0, visible)}${'*'.repeat(Math.max(3, local.length - visible))}@${domain}`;
}

/** E.164 numara: ülke kodu ve son iki hane görünür (`+90*******67`). */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.length < 6) return '***';
  return `${digits.slice(0, 3)}${'*'.repeat(digits.length - 5)}${digits.slice(-2)}`;
}
