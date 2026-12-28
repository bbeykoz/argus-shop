import { Worker } from 'node:worker_threads';
import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { INPUT_SIDE, packVector, toModelInput, VECTOR_SIZE } from './photo-vector.js';

export interface EmbedRequest {
  readonly id: number;
  readonly input: Float32Array;
}
export type EmbedReply =
  | { readonly id: number; readonly vector: Float32Array; readonly error?: undefined }
  | { readonly id: number; readonly error: string };

/** İş parçacığının kullanılan yüzeyi (testte taklit edilir). */
export interface EmbedderThread {
  postMessage(message: EmbedRequest): void;
  terminate(): Promise<unknown>;
  on(event: 'message', listener: (reply: EmbedReply) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
}

/** Kullanılmayan model bellekten atılır (deneme sunucusunda ~150 MB). */
const IDLE_MS = 5 * 60_000;
/** Model yüklenirken de sığsın; yanıt gelmezse iş parçacığı yenilenir. */
const TIMEOUT_MS = 30_000;
/** Bundan fazla bekleyen iş varsa yeni istek geri çevrilir. */
const MAX_WAITING = 8;

/** Model kurulu değil ya da yanıt vermiyor. */
export class EmbedderUnavailable extends Error {}

/**
 * Fotoğrafın görsel özeti (rakip 3c, ADR-0124): DINOv2-small, sunucunun kendisinde. Fotoğraf
 * dışarı gitmez. Model `IMAGE_MODEL_PATH` ile verilir; boşsa özellik kapalıdır.
 */
@Injectable()
export class ImageEmbedder implements OnModuleDestroy {
  private readonly logger = new Logger(ImageEmbedder.name);
  private thread: EmbedderThread | undefined;
  private idle: NodeJS.Timeout | undefined;
  private nextId = 0;
  private readonly waiting = new Map<
    number,
    { resolve(vector: Float32Array): void; reject(error: Error): void }
  >();

  constructor(@Inject(ENV) private readonly env: Env) {}

  get available(): boolean {
    return this.env.IMAGE_MODEL_PATH !== undefined;
  }

  /** Okunamayan dosyada `PhotoUnreadable`, model çalışmıyorsa `EmbedderUnavailable`. */
  async embed(image: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
    if (!this.available) throw new EmbedderUnavailable('IMAGE_MODEL_PATH boş');
    if (this.waiting.size >= MAX_WAITING) throw new EmbedderUnavailable('Sıra dolu');
    return packVector(await this.run(await toModelInput(image)));
  }

  private run(input: Float32Array): Promise<Float32Array> {
    const thread = (this.thread ??= this.start());
    clearTimeout(this.idle);
    const id = (this.nextId += 1);
    return new Promise<Float32Array>((resolve, reject) => {
      const timer = setTimeout(() => this.stop(new EmbedderUnavailable('Süre doldu')), TIMEOUT_MS);
      const settle = () => {
        clearTimeout(timer);
        this.waiting.delete(id);
        if (this.waiting.size === 0) this.rest();
      };
      this.waiting.set(id, {
        resolve: (vector) => {
          settle();
          resolve(vector);
        },
        reject: (error) => {
          settle();
          reject(error);
        },
      });
      thread.postMessage({ id, input });
    });
  }

  private start(): EmbedderThread {
    const thread = this.createThread();
    thread.on('message', (reply) => {
      const job = this.waiting.get(reply.id);
      if (!job) return;
      if (reply.error === undefined) return job.resolve(reply.vector);
      this.logger.error(`Görsel özet çıkarılamadı: ${reply.error}`);
      job.reject(new EmbedderUnavailable(reply.error));
    });
    thread.on('error', (error) => {
      this.logger.error(`Görsel model durdu: ${error.message}`);
      this.stop(new EmbedderUnavailable(error.message));
    });
    return thread;
  }

  protected createThread(): EmbedderThread {
    return new Worker(new URL('./embedder.worker.js', import.meta.url), {
      workerData: { modelPath: this.env.IMAGE_MODEL_PATH, side: INPUT_SIDE, size: VECTOR_SIZE },
    });
  }

  private rest(): void {
    this.idle = setTimeout(() => this.stop(), IDLE_MS);
    this.idle.unref();
  }

  private stop(reason = new EmbedderUnavailable('Kapandı')): void {
    const thread = this.thread;
    this.thread = undefined;
    for (const job of [...this.waiting.values()]) job.reject(reason);
    clearTimeout(this.idle);
    void thread?.terminate();
  }

  onModuleDestroy(): void {
    this.stop();
  }
}
