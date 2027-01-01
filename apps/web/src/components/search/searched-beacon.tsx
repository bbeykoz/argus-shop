'use client';

import { useEffect } from 'react';
import { sendBeacon, whenVisible } from '../../lib/send-beacon';

/** Sonuç veren aramayı trend aramalar için bildirir (ADR-0146); çerez ve kimlik gönderilmez. */
export function SearchedBeacon({ q }: { readonly q: string }) {
  useEffect(() => whenVisible(() => sendBeacon('/api/analytics/searched', { q })), [q]);
  return null;
}
