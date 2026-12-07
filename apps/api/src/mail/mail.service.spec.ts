const { sendMail, close, transportOptions } = vi.hoisted(() => ({
  sendMail: vi.fn(async (_mail: unknown) => ({})),
  close: vi.fn(),
  transportOptions: [] as unknown[],
}));

vi.mock('nodemailer', () => ({
  createTransport: (options: unknown) => {
    transportOptions.push(options);
    return { sendMail, close };
  },
}));

const { MailService } = await import('./mail.service.js');
const { testEnv } = await import('../test-env.js');

const mail = { to: 'a@b.c', subject: 's', text: 't', html: '<p>t</p>' };

describe('MailService', () => {
  it('SMTP ayarlarını kullanır; kullanıcı yoksa kimlik doğrulama eklemez', () => {
    new MailService(testEnv());
    new MailService(testEnv({ SMTP_USER: 'u', SMTP_PASS: 'p', SMTP_SECURE: 'true' }));
    expect(transportOptions).toEqual([
      { host: 'localhost', port: 1025, secure: false },
      { host: 'localhost', port: 1025, secure: true, auth: { user: 'u', pass: 'p' } },
    ]);
  });

  it('gönderen adresini ekler; arka plan gönderimi idle ile beklenir', async () => {
    const service = new MailService(testEnv());
    service.sendInBackground(mail);
    await service.idle();
    expect(sendMail).toHaveBeenCalledWith({ from: 'Argus <no-reply@argus.localhost>', ...mail });
  });

  it('arka plan hatası yutulur ve kapanışta taşıyıcı kapanır', async () => {
    const service = new MailService(testEnv());
    sendMail.mockRejectedValueOnce(new Error('SMTP down'));
    service.sendInBackground(mail);
    await expect(service.onModuleDestroy()).resolves.toBeUndefined();
    expect(close).toHaveBeenCalled();
  });
});
