import { describe, expect, it } from 'vitest';
import { advance, age, DAY, feed, needsAttention, newEgg, RULES, type Pet } from '../src/core/pet';
import { decode, encode } from '../src/core/save';

const MIN = 60_000;
const baby = () => advance(newEgg(), RULES.egg.lasts!);
const child = (over: Partial<Pet> = {}): Pet => ({ ...advance(baby(), RULES.baby.lasts!), ...over });

describe('time', () => {
  it('hatches exactly when the egg time is up', () => {
    expect(advance(newEgg(), RULES.egg.lasts! - 1).stage).toBe('egg');
    expect(baby()).toMatchObject({ stage: 'baby', hunger: 1, happiness: 1, life: 0 });
  });

  it('grows into a child', () => {
    expect(advance(baby(), RULES.baby.lasts! - 1).stage).toBe('baby');
    expect(child().stage).toBe('child');
  });

  it('gives the same pet for one long absence as for many small steps', () => {
    let small = newEgg();
    const step = 7_919;
    const n = 20_000;
    for (let i = 0; i < n; i++) small = advance(small, step);
    expect(advance(newEgg(), step * n)).toEqual(small);
  });

  it('loses hearts on schedule and never goes below zero', () => {
    const c = child({ hunger: 4, happiness: 4 });
    expect(advance(c, 50 * MIN)).toMatchObject({ hunger: 3, happiness: 4 });
    expect(advance(c, 60 * MIN)).toMatchObject({ hunger: 3, happiness: 3 });
    expect(advance(c, 30 * DAY)).toMatchObject({ hunger: 0, happiness: 0 });
  });

  it('ages one year per day after hatching', () => {
    expect(age(advance(baby(), DAY - 1))).toBe(0);
    expect(age(advance(baby(), 3 * DAY))).toBe(3);
  });

  it('ignores negative time and leaves its input alone', () => {
    const egg = newEgg();
    expect(advance(egg, -5)).toEqual(egg);
    advance(egg, DAY);
    expect(egg).toEqual(newEgg());
  });
});

describe('feeding', () => {
  it('meals fill hunger until the pet is full', () => {
    expect(feed(child({ hunger: 3, weight: 5 }), 'meal')).toMatchObject({ hunger: 4, weight: 6 });
    expect(feed(child({ hunger: 4 }), 'meal')).toBeNull();
  });

  it('snacks cheer up and are never refused, but add more weight', () => {
    expect(feed(child({ happiness: 4, weight: 5 }), 'snack')).toMatchObject({ happiness: 4, weight: 7 });
  });

  it('a starving pet keeps its new heart for the full interval', () => {
    const starving = advance(child(), DAY);
    expect(needsAttention(starving)).toBe(true);
    const fed = feed(starving, 'meal')!;
    expect(advance(fed, 50 * MIN - 1).hunger).toBe(1);
    expect(advance(fed, 50 * MIN).hunger).toBe(0);
  });

  it('eggs do not eat', () => expect(feed(newEgg(), 'meal')).toBeNull());
});

describe('save', () => {
  it('round-trips', () => {
    expect(decode(encode(child(), 123))).toEqual({ version: 1, at: 123, pet: child() });
  });

  it.each([null, '', '{', 'null', '{"version":2}', encode({ ...newEgg(), hunger: 9 }, 1), encode({ ...newEgg(), stage: 'toString' as never }, 1)])(
    'rejects %s',
    (text) => expect(decode(text)).toBeNull(),
  );
});
