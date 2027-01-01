import { boardLeader } from './boards-rules.js';

const vote = (listingId: string, choice: 'LOVE' | 'MAYBE' | 'NO') => ({ listingId, choice });

describe('birlikte seçelim: öne çıkan ilan', () => {
  it('puanı en yüksek olan', () => {
    expect(boardLeader([vote('a', 'LOVE'), vote('b', 'MAYBE')])).toBe('a');
    // Bir "olmaz" bir beğeniyi siler.
    expect(
      boardLeader([
        vote('a', 'LOVE'),
        vote('a', 'LOVE'),
        vote('a', 'NO'),
        vote('b', 'MAYBE'),
        vote('b', 'LOVE'),
      ]),
    ).toBe('b');
  });

  it('eşitlikte, oysuz ya da yalnızca "olmaz" oylu listede yok', () => {
    expect(boardLeader([vote('a', 'LOVE'), vote('b', 'LOVE')])).toBeNull();
    expect(boardLeader([])).toBeNull();
    expect(boardLeader([vote('a', 'NO')])).toBeNull();
  });
});
