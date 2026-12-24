'use client';

import { worldCookie, type WorldId } from '@argus/config';
import { useEffect } from 'react';

/** Ziyaret edilen dünyayı tercih çerezine yazar: sonraki ziyarette ana sayfa buraya yönlendirir. */
export function RememberWorld({ id }: { readonly id: WorldId }) {
  useEffect(() => {
    document.cookie = worldCookie(id);
  }, [id]);
  return null;
}
