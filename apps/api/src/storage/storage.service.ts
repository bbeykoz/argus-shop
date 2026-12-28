import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createReadStream, createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';

export interface UploadTicket {
  readonly key: string;
  readonly uploadUrl: string;
  /** Yüklemede aynen gönderilmesi gereken başlıklar (imzanın parçası). */
  readonly headers: Readonly<Record<string, string>>;
  readonly expiresIn: number;
}

export interface StoredObject {
  readonly key: string;
  readonly lastModified: Date;
}

const UPLOAD_TTL_SECONDS = 600;

/**
 * S3 uyumlu depolama (yerelde RustFS). Dosyalar istemciden doğrudan, süreli ve imzalı PUT
 * adresiyle yüklenir; API dosya içeriğini taşımaz. Kova herkese kapalıdır.
 */
@Injectable()
export class StorageService implements OnModuleDestroy {
  private readonly client: S3Client;
  private readonly signer: S3Client;
  private readonly publicBase: string;

  constructor(@Inject(ENV) private readonly env: Env) {
    const base = {
      region: env.S3_REGION,
      forcePathStyle: true,
      credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
    };
    // Sağlama toplamı yalnızca gerektiğinde: akışla yazmada (`rewrite`) S3 uyumlu depolar
    // (RustFS, R2) `aws-chunked` gövdesi yerine düz gövde ve Content-Length alır.
    this.client = new S3Client({
      ...base,
      endpoint: env.S3_ENDPOINT,
      requestChecksumCalculation: 'WHEN_REQUIRED',
    });
    // İmzalı adres tarayıcının erişebildiği uç noktayla üretilir (imza host'u kapsar).
    this.signer = new S3Client({ ...base, endpoint: env.S3_PUBLIC_ENDPOINT || env.S3_ENDPOINT });
    this.publicBase = (
      env.MEDIA_PUBLIC_URL || `${env.S3_PUBLIC_ENDPOINT || env.S3_ENDPOINT}/${env.S3_BUCKET}`
    ).replace(/\/+$/, '');
  }

  /** `public/` önekli nesnenin herkese açık adresi (üretimde CDN). */
  publicUrl(key: string): string {
    if (!key.startsWith('public/')) throw new Error(`Herkese açık olmayan anahtar: ${key}`);
    return `${this.publicBase}/${key}`;
  }

  /** Nesneyi okur; en fazla `maxBytes` (daha büyükse hata). */
  async get(key: string, maxBytes: number): Promise<Uint8Array> {
    const result = await this.client.send(
      new GetObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }),
    );
    if ((result.ContentLength ?? 0) > maxBytes) throw new Error(`Nesne çok büyük: ${key}`);
    const body = await result.Body?.transformToByteArray();
    if (!body || body.length > maxBytes) throw new Error(`Nesne okunamadı: ${key}`);
    return body;
  }

  async createUpload(
    key: string,
    contentType: string,
    contentLength: number,
  ): Promise<UploadTicket> {
    const uploadUrl = await getSignedUrl(
      this.signer,
      new PutObjectCommand({
        Bucket: this.env.S3_BUCKET,
        Key: key,
        ContentType: contentType,
        ContentLength: contentLength,
      }),
      {
        expiresIn: UPLOAD_TTL_SECONDS,
        signableHeaders: new Set(['content-type', 'content-length']),
      },
    );
    return {
      key,
      uploadUrl,
      headers: { 'Content-Type': contentType, 'Content-Length': String(contentLength) },
      expiresIn: UPLOAD_TTL_SECONDS,
    };
  }

  /** Nesne varsa türünü ve boyutunu döner. */
  async head(key: string): Promise<{ contentType: string; size: number } | undefined> {
    try {
      const result = await this.client.send(
        new HeadObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }),
      );
      return { contentType: result.ContentType ?? '', size: result.ContentLength ?? 0 };
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata
        ?.httpStatusCode;
      if (status === 404 || status === 403) return undefined;
      throw error;
    }
  }

  /** Sunucu tarafında üretilen dosyayı yazar (ör. veri dışa aktarma). */
  async put(
    key: string,
    body: string | Uint8Array,
    contentType: string,
    cacheControl?: string,
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.env.S3_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
        ...(cacheControl ? { CacheControl: cacheControl } : {}),
      }),
    );
  }

  /** Nesnenin ilk `bytes` baytı (dosya türünü içerikten doğrulamak için). */
  async peek(key: string, bytes: number): Promise<Uint8Array> {
    return this.range(key, 0, bytes);
  }

  /** Nesnenin `offset` konumundan en çok `length` baytı. */
  async range(key: string, offset: number, length: number): Promise<Uint8Array> {
    const result = await this.client.send(
      new GetObjectCommand({
        Bucket: this.env.S3_BUCKET,
        Key: key,
        Range: `bytes=${offset}-${offset + length - 1}`,
      }),
    );
    const body = await result.Body?.transformToByteArray();
    if (!body) throw new Error(`Nesne okunamadı: ${key}`);
    return body.subarray(0, length);
  }

  /**
   * Nesneyi akışla okuyup başka anahtara yazar; `patch` her parçayı (dosyadaki konumuyla) yerinde
   * değiştirebilir, boyut aynı kalır. Bellekte dosyanın tamamı tutulmaz.
   */
  async rewrite(
    from: string,
    to: string,
    size: number,
    contentType: string,
    patch: (chunk: Uint8Array, offset: number) => void,
  ): Promise<void> {
    const source = await this.client.send(
      new GetObjectCommand({ Bucket: this.env.S3_BUCKET, Key: from }),
    );
    if (!(source.Body instanceof Readable)) throw new Error(`Nesne okunamadı: ${from}`);
    let offset = 0;
    const patched = source.Body.pipe(
      new Transform({
        transform(chunk: Buffer, _encoding, done) {
          patch(chunk, offset);
          offset += chunk.length;
          done(null, chunk);
        },
      }),
    );
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.env.S3_BUCKET,
        Key: to,
        Body: patched,
        ContentType: contentType,
        ContentLength: size,
      }),
    );
  }

  /** Nesneyi akışla yerel dosyaya yazar; `maxBytes` aşılırsa hata (bellekte tutulmaz). */
  async toFile(key: string, path: string, maxBytes: number): Promise<void> {
    const source = await this.client.send(
      new GetObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }),
    );
    if (!(source.Body instanceof Readable)) throw new Error(`Nesne okunamadı: ${key}`);
    let size = 0;
    await pipeline(
      source.Body,
      new Transform({
        transform(chunk: Buffer, _encoding, done) {
          size += chunk.length;
          if (size > maxBytes) done(new Error(`Nesne çok büyük: ${key}`));
          else done(null, chunk);
        },
      }),
      createWriteStream(path),
    );
  }

  /** Yerel dosyayı akışla yazar. */
  async fromFile(
    key: string,
    path: string,
    contentType: string,
    cacheControl?: string,
  ): Promise<void> {
    const { size } = await stat(path);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.env.S3_BUCKET,
        Key: key,
        Body: createReadStream(path),
        ContentType: contentType,
        ContentLength: size,
        ...(cacheControl ? { CacheControl: cacheControl } : {}),
      }),
    );
  }

  /** Nesneyi depo içinde kopyalar (ör. geçici yüklemeden kalıcı yere). */
  async copy(from: string, to: string): Promise<void> {
    await this.client.send(
      new CopyObjectCommand({
        Bucket: this.env.S3_BUCKET,
        Key: to,
        CopySource: `${this.env.S3_BUCKET}/${encodeURIComponent(from).replace(/%2F/g, '/')}`,
      }),
    );
  }

  /** Önekteki nesneleri sayfa sayfa (en çok 1000) listeler. */
  async *list(prefix: string): AsyncGenerator<StoredObject[]> {
    let token: string | undefined;
    do {
      const result = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.env.S3_BUCKET,
          Prefix: prefix,
          ...(token ? { ContinuationToken: token } : {}),
        }),
      );
      yield (result.Contents ?? []).flatMap((object) =>
        object.Key && object.LastModified
          ? [{ key: object.Key, lastModified: object.LastModified }]
          : [],
      );
      token = result.IsTruncated ? result.NextContinuationToken : undefined;
    } while (token);
  }

  /** Nesneyi siler; yoksa hata vermez. */
  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }));
  }

  /** Süreli, imzalı indirme adresi. `filename` verilirse tarayıcı dosyayı indirir. */
  async createDownload(key: string, expiresInSeconds: number, filename?: string): Promise<string> {
    return getSignedUrl(
      this.signer,
      new GetObjectCommand({
        Bucket: this.env.S3_BUCKET,
        Key: key,
        ...(filename ? { ResponseContentDisposition: `attachment; filename="${filename}"` } : {}),
      }),
      { expiresIn: expiresInSeconds },
    );
  }

  onModuleDestroy(): void {
    this.client.destroy();
    this.signer.destroy();
  }
}
