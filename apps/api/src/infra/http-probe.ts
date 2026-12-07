/** Bir HTTP uç noktasının 2xx döndüğünü doğrular (Elasticsearch, S3 sağlık uçları için). */
export async function probeHttp(
  url: string,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

/** Söz verilen işlemi süre sınırıyla çalıştırır. */
export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${timeoutMs} ms içinde yanıt yok`)), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
