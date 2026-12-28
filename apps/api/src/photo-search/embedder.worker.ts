import { readFile } from 'node:fs/promises';
import { parentPort, workerData } from 'node:worker_threads';
import type { EmbedReply, EmbedRequest } from './image-embedder.js';

/**
 * Görsel modeli ayrı iş parçacığında çalıştırır (rakip 3c, ADR-0124): hesap yarım saniye sürer,
 * API'nin istekleri beklemez. Çalıştırıcı WebAssembly'dir; Alpine imajında da çalışır.
 */
interface Session {
  readonly inputNames: readonly string[];
  readonly outputNames: readonly string[];
  run(feeds: Record<string, unknown>): Promise<Record<string, { readonly data: Float32Array }>>;
}
interface Runtime {
  readonly env: { readonly wasm: { numThreads?: number } };
  readonly InferenceSession: { create(model: Uint8Array): Promise<Session> };
  readonly Tensor: new (type: 'float32', data: Float32Array, dims: readonly number[]) => unknown;
}

const { modelPath, side, size } = workerData as {
  readonly modelPath: string;
  readonly side: number;
  readonly size: number;
};

/** Paketin tür dosyası Node girişine bağlı değil: ad değişkenden okunur, kullanılan yüzey yukarıda. */
const RUNTIME: string = 'onnxruntime-web';

async function load(): Promise<{ readonly runtime: Runtime; readonly session: Session }> {
  const runtime = (await import(RUNTIME)) as Runtime;
  runtime.env.wasm.numThreads = 1;
  return { runtime, session: await runtime.InferenceSession.create(await readFile(modelPath)) };
}

const ready = load();
// Hata ilk istekte bildirilir; o ana kadar süreci düşürmesin.
ready.catch(() => undefined);

parentPort!.on('message', ({ id, input }: EmbedRequest) => {
  void (async () => {
    let reply: EmbedReply;
    try {
      const { runtime, session } = await ready;
      const output = await session.run({
        [session.inputNames[0]!]: new runtime.Tensor('float32', input, [1, 3, side, side]),
      });
      // Çıktı: bütün görselin özeti (ilk satır) ve parçaların özetleri.
      reply = { id, vector: output[session.outputNames[0]!]!.data.slice(0, size) };
    } catch (error) {
      reply = { id, error: String(error) };
    }
    parentPort!.postMessage(reply);
  })();
});
