import { DEV_SMS_DOMAIN, DevSmsProvider } from './dev-sms.provider.js';

describe('DevSmsProvider', () => {
  it("SMS'i numaraya özel adrese e-posta olarak gönderir", async () => {
    const mail = { sendInBackground: vi.fn() };
    await new DevSmsProvider(mail as never).send('+359888123456', 'Код: 123456');
    expect(mail.sendInBackground).toHaveBeenCalledWith({
      to: `359888123456@${DEV_SMS_DOMAIN}`,
      subject: 'SMS +359888123456',
      text: 'Код: 123456',
      html: '',
    });
  });
});
