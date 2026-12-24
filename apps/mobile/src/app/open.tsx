import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Loading } from '../components/ui';
import { useSession } from '../lib/session';
import { useOpenLink } from '../lib/use-open-link';

/**
 * Siteden gelen bağlantının ara durağı (ADR-0093): `+native-intent` site adreslerini buraya
 * yönlendirir, çünkü orada marketi ve oturumu bilmeyiz. Burada ekran açılır, gerekirse market
 * değişir; ekranı olmayan sayfa sitede açılır ve ana sayfaya dönülür.
 */
export default function OpenLinkScreen() {
  const { url } = useLocalSearchParams<{ url?: string }>();
  const { status } = useSession();
  const open = useOpenLink('replace');
  const done = useRef(false);

  useEffect(() => {
    if (done.current || status === 'loading') return;
    done.current = true;
    void open(typeof url === 'string' ? url : '').then((result) => {
      if (result !== 'app') router.replace('/');
    });
  }, [open, status, url]);

  return <Loading />;
}
