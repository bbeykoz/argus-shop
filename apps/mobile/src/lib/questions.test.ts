import { ME } from '../test/render';
import { askMode } from './questions';

const listing = { status: 'ACTIVE', seller: { id: 'tr_s1' } } as Parameters<typeof askMode>[0];
const verified = { ...ME, phoneVerified: true };

it('soru sorma durumu', () => {
  expect(askMode(listing, 'TR', null)).toBe('login');
  expect(askMode(listing, 'TR', verified)).toBe('ask');
  expect(askMode(listing, 'TR', ME)).toBe('phone');
  expect(askMode(listing, 'BG', verified)).toBe('otherMarket');
  expect(askMode(listing, 'TR', { ...verified, id: 'tr_s1' })).toBe('closed');
  expect(askMode(listing, 'TR', { ...verified, status: 'RESTRICTED' })).toBe('closed');
  expect(askMode({ ...listing, status: 'SOLD' }, 'TR', null)).toBe('closed');
});
