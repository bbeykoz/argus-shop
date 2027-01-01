/** Yanıtı beklenmeyen küçük bildirim; sayfa kapanırken de gider. Hata ziyaretçiyi etkilemez. */
export function sendBeacon(endpoint: string, body: object): void {
  const json = JSON.stringify(body);
  const sent =
    typeof navigator.sendBeacon === 'function' &&
    navigator.sendBeacon(endpoint, new Blob([json], { type: 'application/json' }));
  if (sent) return;
  void fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: json,
    keepalive: true,
  }).catch(() => undefined);
}

/** Sayfa görünür olunca bir kez çalışır (arka plan sekmesi öne gelince); dönüşü temizler. */
export function whenVisible(run: () => void): () => void {
  let done = false;
  const check = () => {
    if (done || document.visibilityState !== 'visible') return;
    done = true;
    run();
  };
  check();
  document.addEventListener('visibilitychange', check);
  return () => document.removeEventListener('visibilitychange', check);
}
