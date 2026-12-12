'use client';

import { useEffect, type RefObject } from 'react';

/**
 * Gösterim sayımı (ADR-0059): reklamın en az yarısı bir saniye görünürse jeton kuyruğa girer;
 * kuyruk kısa aralıkla toplu gönderilir. Sayfa kapanırken de gitsin diye `sendBeacon`.
 * Aynı jeton bir sayfa yüklemesinde bir kez gönderilir; tekilleştirmenin asıl yeri API'dir.
 */
const ENDPOINT = '/api/ad/impressions';
const VISIBLE_MS = 1000;
const FLUSH_MS = 800;
const MAX_BATCH = 10;

const sent = new Set<string>();
const queue: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  while (queue.length > 0) {
    const tokens = queue.splice(0, MAX_BATCH);
    const body = JSON.stringify({ tokens });
    const beacon =
      typeof navigator.sendBeacon === 'function' &&
      navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'application/json' }));
    if (!beacon) {
      void fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => undefined);
    }
  }
}

export function recordImpression(token: string) {
  if (sent.has(token)) return;
  sent.add(token);
  queue.push(token);
  timer ??= setTimeout(flush, FLUSH_MS);
}

/** Öğe görünür kaldığında gösterimi kaydeder. */
export function useImpression(ref: RefObject<HTMLElement | null>, token: string) {
  useEffect(() => {
    const element = ref.current;
    if (!element || sent.has(token)) return;
    let visible: ReturnType<typeof setTimeout> | null = null;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          visible ??= setTimeout(() => {
            recordImpression(token);
            observer.disconnect();
          }, VISIBLE_MS);
        } else if (visible) {
          clearTimeout(visible);
          visible = null;
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (visible) clearTimeout(visible);
    };
  }, [ref, token]);
}
