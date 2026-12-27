import { marketDefaults } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { asSlides, newSlide, withSlide, withText } from './slides';

const { slides } = marketDefaults('TR').homeHero;

describe('afiş düzenleme', () => {
  it('yalnızca afiş listesini tanır', () => {
    expect(asSlides(slides)).toBe(slides);
    expect(asSlides([{ code: 'retail' }])).toBeNull();
    expect(asSlides('x')).toBeNull();
  });

  it('tek afişi değiştirir', () => {
    const next = withSlide(slides, 'games', { enabled: false });
    expect(next.filter((s) => !s.enabled).map((s) => s.id)).toEqual(['games']);
  });

  it('metin yazılınca dil açılır, bütün alanlar boşalınca hazır metne döner', () => {
    const written = withText(slides[0]!, 'tr', 'title', 'Bahar');
    expect(written.texts.tr).toEqual({ title: 'Bahar', body: '', cta: '' });
    expect(written.texts.bg).toBeNull();
    expect(withText(written, 'tr', 'title', ' ').texts.tr).toBeNull();
  });

  it('yeni afiş boştaki kimlikle, sona ve kapalı eklenir', () => {
    const one = newSlide(slides);
    expect(one).toMatchObject({ id: 'ozel-1', enabled: false, order: slides.length + 1 });
    expect(newSlide([...slides, one]).id).toBe('ozel-2');
  });
});
