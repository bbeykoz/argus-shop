import type { z } from 'zod';
import { authFor, meta } from '../../test/kyc-helpers.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { STAFF_ROLE } from '../staff/staff.guard.js';
import type { ModerationRulesService } from './moderation-rules.service.js';
import { ModerationController } from './moderation.controller.js';
import { ruleCreateSchema, ruleTestSchema, ruleUpdateSchema } from './moderation.schemas.js';

const user = authFor('TR');

describe('ModerationController', () => {
  it('ADMIN ister; marketi yoldan alır; sorguyu doğrular', async () => {
    const rules = {
      list: vi.fn(async () => ({ items: [], nextCursor: null })),
      create: vi.fn(async () => ({ id: 'r1' })),
      update: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
      test: vi.fn(async () => ({ contacts: [], terms: [] })),
    };
    const c = new ModerationController(rules as unknown as ModerationRulesService);
    expect(Reflect.getMetadata(STAFF_ROLE, ModerationController)).toEqual(['ADMIN']);

    await c.list('bg', { reason: 'DRUGS', active: 'false', q: 'x' });
    expect(rules.list).toHaveBeenCalledWith('BG', { reason: 'DRUGS', active: false, q: 'x' });
    await c.list('tr', { reason: 'NOPE' });
    expect(rules.list).toHaveBeenLastCalledWith('TR', {});

    const body = {
      term: 'x',
      locale: null,
      wholeWord: false,
      action: 'BLOCK',
      reason: 'DRUGS',
    } as const;
    await c.create('tr', body, user, meta);
    expect(rules.create).toHaveBeenCalledWith('TR', body, user, meta);
    await c.update('tr', 'r1', { active: false }, user, meta);
    expect(rules.update).toHaveBeenCalledWith('TR', 'r1', { active: false }, user, meta);
    await c.remove('bg', 'r1', user, meta);
    expect(rules.remove).toHaveBeenCalledWith('BG', 'r1', user, meta);
    await c.test('bg', { text: 'metin', locale: 'bg' });
    expect(rules.test).toHaveBeenCalledWith('BG', 'metin', 'bg');
  });

  it('şemalar', () => {
    const parse = (schema: z.ZodType, value: unknown) => {
      try {
        return new ZodBodyPipe(schema).transform(value);
      } catch {
        return 'invalid';
      }
    };
    expect(parse(ruleCreateSchema, { term: ' kokain ', action: 'BLOCK', reason: 'DRUGS' })).toEqual(
      { term: 'kokain', locale: null, wholeWord: false, action: 'BLOCK', reason: 'DRUGS' },
    );
    expect(parse(ruleCreateSchema, { term: '', action: 'BLOCK', reason: 'DRUGS' })).toBe('invalid');
    expect(parse(ruleCreateSchema, { term: 'a', action: 'DROP', reason: 'DRUGS' })).toBe('invalid');
    expect(parse(ruleUpdateSchema, {})).toBe('invalid');
    expect(parse(ruleUpdateSchema, { locale: null })).toEqual({ locale: null });
    expect(parse(ruleTestSchema, { text: 'x', locale: 'de' })).toBe('invalid');
  });
});
