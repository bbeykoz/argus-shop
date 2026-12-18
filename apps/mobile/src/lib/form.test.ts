import i18n from '../i18n';
import { formErrors } from './form';

describe('formErrors', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('tr');
  });

  it('alan hatalarını çevirir ve genel mesajı gizler', () => {
    const result = formErrors(
      {
        status: 400,
        code: 'common.errors.validation',
        message: 'Gönderilen bilgiler geçersiz.',
        fields: [
          { field: 'email', code: 'invalid_format' },
          { field: 'password', code: 'weird_code' },
        ],
      },
      i18n.t,
    );
    expect(result).toEqual({
      message: undefined,
      fields: { email: 'Biçim geçersiz.', password: 'Bu alanı kontrol et.' },
    });
  });

  it('alan hatası yoksa API mesajını gösterir', () => {
    const result = formErrors(
      {
        status: 401,
        code: 'auth.errors.invalidCredentials',
        message: 'E-posta veya şifre hatalı.',
      },
      i18n.t,
    );
    expect(result).toEqual({ message: 'E-posta veya şifre hatalı.', fields: {} });
  });
});
