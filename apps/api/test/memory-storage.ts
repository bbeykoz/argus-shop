import { readFile, writeFile } from 'node:fs/promises';
import type { UploadTicket } from '../src/storage/storage.service.js';

/** S3 yerine bellek içi depo (birim ve entegrasyon testleri). */
export class MemoryStorage {
  readonly objects = new Map<
    string,
    { contentType: string; size: number; cacheControl?: string }
  >();
  /** Metin dosyaları (dışa aktarma) okunabilir biçimde. */
  readonly bodies = new Map<string, string>();
  readonly binaries = new Map<string, Uint8Array>();
  createUpload(key: string, contentType: string, contentLength: number): Promise<UploadTicket> {
    return Promise.resolve({
      key,
      uploadUrl: `http://storage.test/${key}`,
      headers: { 'Content-Type': contentType, 'Content-Length': String(contentLength) },
      expiresIn: 600,
    });
  }
  /** Tarayıcının imzalı adrese yüklemesinin yerine. */
  upload(key: string, body: Uint8Array, contentType: string): void {
    this.objects.set(key, { contentType, size: body.length });
    this.binaries.set(key, body);
  }
  head(key: string): Promise<{ contentType: string; size: number } | undefined> {
    const object = this.objects.get(key);
    return Promise.resolve(object && { contentType: object.contentType, size: object.size });
  }
  get(key: string): Promise<Uint8Array> {
    const body = this.binaries.get(key);
    return body ? Promise.resolve(body) : Promise.reject(new Error(`NoSuchKey: ${key}`));
  }
  peek(key: string, bytes: number): Promise<Uint8Array> {
    const body = this.binaries.get(key);
    return body
      ? Promise.resolve(body.subarray(0, bytes))
      : Promise.reject(new Error(`NoSuchKey: ${key}`));
  }
  range(key: string, offset: number, length: number): Promise<Uint8Array> {
    const body = this.binaries.get(key);
    return body
      ? Promise.resolve(body.subarray(offset, offset + length))
      : Promise.reject(new Error(`NoSuchKey: ${key}`));
  }
  rewrite(
    from: string,
    to: string,
    size: number,
    contentType: string,
    patch: (chunk: Uint8Array, offset: number) => void,
  ): Promise<void> {
    const body = this.binaries.get(from);
    if (!body || body.length !== size) return Promise.reject(new Error(`NoSuchKey: ${from}`));
    const copy = new Uint8Array(body);
    // Akışı taklit eder: iki parça.
    const half = Math.floor(copy.length / 2);
    patch(copy.subarray(0, half), 0);
    patch(copy.subarray(half), half);
    this.objects.set(to, { contentType, size });
    this.binaries.set(to, copy);
    return Promise.resolve();
  }
  async toFile(key: string, path: string, maxBytes: number): Promise<void> {
    const body = await this.get(key);
    if (body.length > maxBytes) throw new Error(`Nesne çok büyük: ${key}`);
    await writeFile(path, body);
  }
  async fromFile(
    key: string,
    path: string,
    contentType: string,
    cacheControl?: string,
  ): Promise<void> {
    await this.put(key, new Uint8Array(await readFile(path)), contentType, cacheControl);
  }
  copy(from: string, to: string): Promise<void> {
    const object = this.objects.get(from);
    if (!object) return Promise.reject(new Error(`NoSuchKey: ${from}`));
    this.objects.set(to, { ...object });
    const body = this.binaries.get(from);
    if (body) this.binaries.set(to, body);
    return Promise.resolve();
  }
  put(
    key: string,
    body: string | Uint8Array,
    contentType: string,
    cacheControl?: string,
  ): Promise<void> {
    const size = typeof body === 'string' ? Buffer.byteLength(body) : body.length;
    this.objects.set(key, { contentType, size, ...(cacheControl ? { cacheControl } : {}) });
    if (typeof body === 'string') this.bodies.set(key, body);
    else this.binaries.set(key, body);
    return Promise.resolve();
  }
  delete(key: string): Promise<void> {
    this.objects.delete(key);
    this.bodies.delete(key);
    this.binaries.delete(key);
    return Promise.resolve();
  }
  publicUrl(key: string): string {
    return `http://media.test/${key}`;
  }
  createDownload(key: string, expiresIn: number): Promise<string> {
    return Promise.resolve(`http://storage.test/${key}?expires=${expiresIn}`);
  }
  onModuleDestroy(): void {}
}
