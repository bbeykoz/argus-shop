import { focusCategory } from './search-focus.js';

interface Node {
  readonly id: string;
  readonly name: string;
  readonly children: Node[];
}
const node = (id: string, children: Node[] = []): Node => ({
  id,
  name: id.toUpperCase(),
  children,
});
const ROOTS = [node('home', [node('phones', [node('mobile'), node('cases')])]), node('cars')];

describe('focusCategory', () => {
  it('sonuçların toplandığı en alt kategoriye iner', () => {
    const counts = new Map([
      ['home', 9],
      ['phones', 8],
      ['mobile', 6],
      ['cases', 2],
      ['cars', 1],
    ]);
    expect(focusCategory(ROOTS, counts, 10)).toEqual({ id: 'mobile', name: 'MOBILE' });
    counts.set('mobile', 5);
    expect(focusCategory(ROOTS, counts, 10)?.id).toBe('phones');
  });

  it('dağınık ya da boş sonuçta kategori yok', () => {
    expect(
      focusCategory(
        ROOTS,
        new Map([
          ['home', 5],
          ['cars', 5],
        ]),
        10,
      ),
    ).toBeNull();
    expect(focusCategory(ROOTS, new Map(), 0)).toBeNull();
  });
});
