import sharp from 'sharp';
import { testEnv } from '../test-env.js';
import {
  EmbedderUnavailable,
  ImageEmbedder,
  type EmbedderThread,
  type EmbedReply,
  type EmbedRequest,
} from './image-embedder.js';
import { PhotoUnreadable, VECTOR_SIZE } from './photo-vector.js';

class FakeThread implements EmbedderThread {
  readonly requests: EmbedRequest[] = [];
  readonly terminate = vi.fn(async () => 0);
  private onMessage: (reply: EmbedReply) => void = () => undefined;
  private onError: (error: Error) => void = () => undefined;

  postMessage(message: EmbedRequest) {
    this.requests.push(message);
  }
  on(event: 'message' | 'error', listener: never) {
    if (event === 'message') this.onMessage = listener;
    else this.onError = listener;
    return this;
  }
  answer(index = this.requests.length - 1) {
    this.onMessage({ id: this.requests[index]!.id, vector: new Float32Array(VECTOR_SIZE).fill(1) });
  }
  refuse(error: string) {
    this.onMessage({ id: this.requests.at(-1)!.id, error });
  }
  crash(message: string) {
    this.onError(new Error(message));
  }
}

class TestEmbedder extends ImageEmbedder {
  readonly threads: FakeThread[] = [];
  protected override createThread() {
    const thread = new FakeThread();
    this.threads.push(thread);
    return thread;
  }
}

const image = await sharp({
  create: { width: 32, height: 32, channels: 3, background: '#48a' },
})
  .png()
  .toBuffer();

const setup = (path: string | null = '/model.onnx') =>
  new TestEmbedder(testEnv(path ? { IMAGE_MODEL_PATH: path } : {}));
/** İş parçacığına ulaşan istek sayısı `count` olana kadar bekler. */
const sent = (embedder: TestEmbedder, count: number, thread = 0) =>
  vi.waitFor(() => expect(embedder.threads[thread]?.requests).toHaveLength(count));

describe('ImageEmbedder', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('model yoksa çalışmaz ve iş parçacığı açmaz', async () => {
    const embedder = setup(null);
    expect(embedder.available).toBe(false);
    await expect(embedder.embed(image)).rejects.toBeInstanceOf(EmbedderUnavailable);
    expect(embedder.threads).toHaveLength(0);
  });

  it('tek iş parçacığı kullanır; yanıtlar kendi isteğine döner', async () => {
    const embedder = setup();
    const first = embedder.embed(image);
    await sent(embedder, 1);
    const second = embedder.embed(image);
    await sent(embedder, 2);
    embedder.threads[0]!.answer(1);
    await expect(second).resolves.toHaveLength(VECTOR_SIZE);
    embedder.threads[0]!.answer(0);
    await expect(first).resolves.toHaveLength(VECTOR_SIZE);
    // Geciken yanıt kimseyi beklemiyor.
    embedder.threads[0]!.answer(0);
    expect(embedder.threads).toHaveLength(1);
    embedder.onModuleDestroy();
    expect(embedder.threads[0]!.terminate).toHaveBeenCalled();
  });

  it('okunamayan dosya modele gitmez', async () => {
    const embedder = setup();
    await expect(embedder.embed(Buffer.from('x'))).rejects.toBeInstanceOf(PhotoUnreadable);
    expect(embedder.threads).toHaveLength(0);
  });

  it('model hatası isteği düşürür; çöken iş parçacığı sonraki istekte yenilenir', async () => {
    const embedder = setup();
    const refused = embedder.embed(image);
    await sent(embedder, 1);
    embedder.threads[0]!.refuse('bozuk');
    await expect(refused).rejects.toThrow('bozuk');
    const crashed = embedder.embed(image);
    await sent(embedder, 2);
    embedder.threads[0]!.crash('bellek');
    await expect(crashed).rejects.toThrow('bellek');
    const next = embedder.embed(image);
    await sent(embedder, 1, 1);
    embedder.threads[1]!.answer();
    await expect(next).resolves.toHaveLength(VECTOR_SIZE);
    embedder.onModuleDestroy();
  });

  it('sıra dolunca yeni istek geri çevrilir', async () => {
    const embedder = setup();
    const waiting = Array.from({ length: 8 }, () => embedder.embed(image));
    await sent(embedder, 8);
    await expect(embedder.embed(image)).rejects.toThrow('Sıra dolu');
    embedder.threads[0]!.requests.forEach((_, i) => embedder.threads[0]!.answer(i));
    await Promise.all(waiting);
    embedder.onModuleDestroy();
  });

  it('yanıt gelmezse 30 saniyede vazgeçer; boşta kalan model 5 dakikada kapanır', async () => {
    const embedder = setup();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const settle = async (count: number, thread: number) => {
      while (embedder.threads[thread]?.requests.length !== count) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    };
    const late = embedder.embed(image);
    const failed = expect(late).rejects.toThrow('Süre doldu');
    await settle(1, 0);
    vi.advanceTimersByTime(30_000);
    await failed;
    expect(embedder.threads[0]!.terminate).toHaveBeenCalled();

    const next = embedder.embed(image);
    await settle(1, 1);
    embedder.threads[1]!.answer();
    await next;
    expect(embedder.threads[1]!.terminate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5 * 60_000);
    expect(embedder.threads[1]!.terminate).toHaveBeenCalled();
  });
});
