import { describe, expect, it } from 'vitest';
import { advance, DAY, HOUR, newEgg, nextEgg, RULES, type Pet } from '../src/core/pet';
import { readCode, visit, visitCode } from '../src/core/visit';

const NOW = 1_900_000_000_000;
const pet = (over: Partial<Pet> = {}): Pet => ({
  ...newEgg(9 * HOUR, 'aaaaaaa'), stage: 'child', hunger: 4, happiness: 2, ...over,
});
const adult = (over: Partial<Pet> = {}) => pet({ stage: 'adult', form: 'blossom', ...over });
const guest = { id: 'bbbbbbb', kind: 'morel' } as const;

describe('codes', () => {
  const code = visitCode(adult({ id: 'x7k2m9q', form: 'thistle' }), NOW)!;

  it('carry the pet, alone, in a link or in a message', () => {
    expect(code).toMatch(/^[a-z0-9-]+$/);
    for (const text of [code, code.toUpperCase(), `https://example.com/pet/#${code}`, `Here it is:\n${code}. See you!`]) {
      expect(readCode(text, NOW)).toEqual({ id: 'x7k2m9q', kind: 'thistle' });
    }
  });

  it('are refused when damaged, too old or from the future', () => {
    expect(readCode('hello', NOW)).toBe('invalid');
    expect(readCode(code.replace('x7k2m9q', 'x7k2m9r'), NOW)).toBe('invalid');
    expect(readCode(code.slice(0, -1), NOW)).toBe('invalid');
    expect(readCode(code, NOW + 47 * HOUR)).toHaveProperty('kind');
    expect(readCode(code, NOW + 50 * HOUR)).toBe('expired');
    expect(readCode(code, NOW - DAY)).toBe('invalid');
  });

  it('are only for pets that can travel', () => {
    expect(visitCode(newEgg(0, 'aaaaaaa'), NOW)).toBeNull();
    expect(visitCode(pet({ sick: 1 }), NOW)).toBeNull();
    expect(visitCode(pet({ dead: 'age' }), NOW)).toBeNull();
    expect(visitCode(pet({ stage: 'baby' }), NOW)).not.toBeNull();
  });
});

describe('visit', () => {
  it('cheers the pet up, once a day per visitor', () => {
    const first = visit(pet(), guest);
    if (typeof first === 'string') throw new Error(first);
    expect(first).toMatchObject({ egg: false, pet: { happiness: 3, mate: null } });
    expect(visit(first.pet, guest)).toBe('again');
    expect(visit(first.pet, { ...guest, id: 'ccccccc' })).toHaveProperty('pet');
    expect(visit({ ...first.pet, life: DAY }, guest)).toHaveProperty('pet');
  });

  it('needs another pet, and a host that is up and well', () => {
    expect(visit(pet(), { ...guest, id: 'aaaaaaa' })).toBe('self');
    for (const over of [{ sick: 1 }, { clock: 0 }, { stage: 'egg' }, { dead: 'age' }] as const) {
      expect(visit(pet(over), guest)).toBe('busy');
    }
  });

  it('gives an egg to two adults, and only one', () => {
    const met = visit(adult(), guest);
    if (typeof met === 'string') throw new Error(met);
    expect(met).toMatchObject({ egg: true, pet: { mate: 'morel' } });
    expect(visit(met.pet, { id: 'ccccccc', kind: 'prickle' })).toMatchObject({ egg: false, pet: { mate: 'morel' } });
    expect(visit(adult(), { ...guest, kind: 'budling' })).toMatchObject({ egg: false });
  });
});

describe('family', () => {
  it('starts the next generation with a head start', () => {
    const egg = nextEgg(adult({ mate: 'morel', generation: 3 }), 9 * HOUR, 'ddddddd');
    expect(egg).toMatchObject({ id: 'ddddddd', stage: 'egg', generation: 4, parents: ['blossom', 'morel'] });
    expect(advance(egg, RULES.egg.lasts!)).toMatchObject({ stage: 'baby', hunger: 2, happiness: 2, discipline: 1 });
    expect(nextEgg(adult({ generation: 3 }), 0, 'ddddddd')).toEqual(newEgg(0, 'ddddddd'));
  });
});
