import { describe, expect, it } from 'vitest';
import { firstImage, fitWithin, readPreview, rememberPreview } from './photo-search';

const memory = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
};

describe('fitWithin', () => {
  it('uzun kenarı sınıra indirir, oranı korur; küçüğü büyütmez', () => {
    expect(fitWithin(4000, 3000, 640)).toEqual({ width: 640, height: 480 });
    expect(fitWithin(300, 1200, 640)).toEqual({ width: 160, height: 640 });
    expect(fitWithin(200, 100, 640)).toEqual({ width: 200, height: 100 });
    expect(fitWithin(5000, 1, 640)).toEqual({ width: 640, height: 1 });
  });
});

describe('firstImage', () => {
  it('ilk görseli bulur; görsel yoksa null', () => {
    const text = new File(['a'], 'a.txt', { type: 'text/plain' });
    const photo = new File(['b'], 'b.png', { type: 'image/png' });
    expect(firstImage([text, photo])).toBe(photo);
    expect(firstImage([text])).toBeNull();
    expect(firstImage(null)).toBeNull();
  });
});

describe('önizleme', () => {
  const preview = 'data:image/jpeg;base64,AAAA';

  it('yalnızca kendi aramasında görünür', () => {
    const store = memory();
    rememberPreview(store, 'a', preview);
    expect(readPreview(store, 'a')).toBe(preview);
    expect(readPreview(store, 'b')).toBeNull();
  });

  it('bozuk, yabancı ya da kapalı depoda null; yazma hatası aramayı bozmaz', () => {
    const store = memory();
    expect(readPreview(store, 'a')).toBeNull();
    store.setItem('argus-photo-search', '{bozuk');
    expect(readPreview(store, 'a')).toBeNull();
    rememberPreview(store, 'a', 'https://example.com/x.jpg');
    expect(readPreview(store, 'a')).toBeNull();
    const closed = {
      getItem: () => null,
      setItem: () => {
        throw new Error('dolu');
      },
    };
    expect(() => rememberPreview(closed, 'a', preview)).not.toThrow();
    expect(() => rememberPreview(null, 'a', preview)).not.toThrow();
    expect(readPreview(null, 'a')).toBeNull();
  });
});
