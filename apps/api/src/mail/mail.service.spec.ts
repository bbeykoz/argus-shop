const { sendMail, close, transportOptions, queueAdd, workers } = vi.hoisted(() => ({
  sendMail: vi.fn(async (_mail: unknown) => ({})),
  close: vi.fn(),
  transportOptions: [] as unknown[],
  queueAdd: vi.fn(async (_name: string, _data: unknown): Promise<unknown> => ({})),
  workers: [] as { processor: (job: { data: unknown }) => Promise<unknown> }[],
}));

vi.mock('bullmq', () => ({
  Queue: class {
    add = queueAdd;
    close = vi.fn(async () => undefined);
  },
  Worker: class {
    constructor(_name: string, processor: (job: { data: unknown }) => Promise<unknown>) {
      workers.push({ processor });
    }
    on = vi.fn();
    close = vi.fn(async () => undefined);
  },
}));

vi.mock('ioredis', () => ({
  Redis: class {
    on = vi.fn();
    quit = vi.fn(async () => 'OK');
  },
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

  it('kuyruk açıkken e-posta kuyruğa yazılır; worker gönderir', async () => {
    const env = testEnv({ MAIL_QUEUE_ENABLED: 'true', JOBS_WORKER_ENABLED: 'true' });
    const service = new MailService(env);
    service.onApplicationBootstrap();
    sendMail.mockClear();
    service.sendInBackground(mail);
    await service.idle();
    expect(queueAdd).toHaveBeenCalledWith('send', mail);
    expect(sendMail).not.toHaveBeenCalled();
    await workers.at(-1)!.processor({ data: mail });
    expect(sendMail).toHaveBeenCalledWith({ from: 'Argus <no-reply@argus.localhost>', ...mail });
    await service.onModuleDestroy();
  });

  it('kuyruğa yazılamazsa doğrudan gönderir', async () => {
    const service = new MailService(testEnv({ MAIL_QUEUE_ENABLED: 'true' }));
    sendMail.mockClear();
    queueAdd.mockRejectedValueOnce(new Error('redis down'));
    service.sendInBackground(mail);
    await service.idle();
    expect(sendMail).toHaveBeenCalledTimes(1);
  });
});
