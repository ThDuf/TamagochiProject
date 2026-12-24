import { describe, expect, it } from 'vitest';
import {
  advance, age, CARE, clean, DAY, feed, giveMedicine, HOUR, isAsleep, LIFESPAN, needsAttention, newEgg, nextAdult, nextTeen,
  play, RULES,
  scold, setClock, toggleLights, type Pet,
} from '../src/core/pet';
import { decode, encode as encodeSave, type Link } from '../src/core/save';

const LINK: Link = { rev: 'r1', seen: ['r0'], fresh: false };
const encode = (pet: Pet, at: number) => encodeSave(pet, at, LINK);

const MIN = 60_000;
const NINE = 9 * HOUR;
const egg = () => newEgg(NINE, 'aaaaaaa');
const baby = () => advance(egg(), RULES.egg.lasts!);
/** A contented child at nine in the morning. */
const child = (over: Partial<Pet> = {}): Pet => ({ ...egg(), stage: 'child', hunger: 4, happiness: 4, ...over });

describe('time', () => {
  it('hatches exactly when the egg time is up', () => {
    expect(advance(egg(), RULES.egg.lasts! - 1).stage).toBe('egg');
    expect(baby()).toMatchObject({ stage: 'baby', hunger: 1, happiness: 1, life: 0 });
  });

  it('grows into a child', () => {
    expect(advance(baby(), RULES.baby.lasts! - 1).stage).toBe('baby');
    expect(advance(baby(), RULES.baby.lasts!).stage).toBe('child');
  });

  it.each([
    ['an egg left alone until it dies', egg()],
    ['a healthy child', child()],
    ['a sick child in a mess at night', child({ clock: 22 * HOUR, sick: 1, poops: 2 })],
  ])('gives the same pet for one long absence as for many small steps: %s', (_, start) => {
    const step = 97_919;
    let small = start;
    for (let i = 1; i <= 2_000; i++) {
      small = advance(small, step);
      if (i % 50 === 0) expect(advance(start, step * i)).toEqual(small);
    }
    expect(small.dead).not.toBeNull();
  });

  it('loses hearts on schedule', () => {
    expect(advance(child(), 50 * MIN)).toMatchObject({ hunger: 3, happiness: 4 });
    expect(advance(child(), 60 * MIN)).toMatchObject({ hunger: 3, happiness: 3 });
  });

  it('ages one year per day after hatching', () => {
    expect(age({ ...child(), life: DAY - 1 })).toBe(0);
    expect(age(advance({ ...child(), life: DAY - 1 }, 1))).toBe(1);
  });

  it('ignores negative time and leaves its input alone', () => {
    const e = egg();
    expect(advance(e, -5)).toEqual(e);
    advance(e, DAY);
    expect(e).toEqual(egg());
  });
});

describe('sleep', () => {
  const evening = child({ clock: 20 * HOUR - 1 });

  it('sleeps from 20:00 to 9:00 and wakes with the lights on', () => {
    expect(isAsleep(evening)).toBe(false);
    const night = advance(evening, 1);
    expect(isAsleep(night)).toBe(true);
    expect(needsAttention(night)).toBe(true);
    const dark = toggleLights(night)!;
    expect(needsAttention(dark)).toBe(false);
    expect(isAsleep(advance(dark, 13 * HOUR - 1))).toBe(true);
    expect(advance(dark, 13 * HOUR)).toMatchObject({ lightsOff: false, mistakes: 0, hunger: 4, happiness: 4, clock: NINE });
  });

  it('counts one mistake a night if the lights stay on', () => {
    expect(advance(evening, 13 * HOUR).mistakes).toBe(1);
  });

  it('does not eat, play or listen while asleep', () => {
    const night = child({ clock: 0, hunger: 1 });
    expect([feed(night, 'meal'), play(night, true), scold(night)]).toEqual([null, null, null]);
  });

  it('wakes properly when the clock is corrected past morning', () => {
    const dark = child({ clock: 8.5 * HOUR, lightsOff: true });
    expect(setClock(dark, 9.5 * HOUR).lightsOff).toBe(false);
  });
});

describe('feeding and playing', () => {
  it('meals fill hunger until the pet is full', () => {
    expect(feed(child({ hunger: 3 }), 'meal')).toMatchObject({ hunger: 4, weight: 6 });
    expect(feed(child(), 'meal')).toBeNull();
  });

  it('too many snacks without meals make it sick', () => {
    let p = child();
    for (let i = 1; i < CARE.sweetsToSick; i++) p = feed(p, 'snack')!;
    expect(p.sick).toBe(0);
    expect(feed(p, 'snack')!.sick).toBeGreaterThan(0);
    const balanced = feed(feed({ ...p, hunger: 1 }, 'meal')!, 'snack')!;
    expect(balanced.sick).toBe(0);
  });

  it('a starving pet keeps its new heart for the full interval, and starvation starts over', () => {
    const starving = child({ hunger: 0, timers: { ...egg().timers, starving: CARE.starvation - 1 } });
    const fed = feed(starving, 'meal')!;
    expect(advance(fed, 50 * MIN - 1).hunger).toBe(1);
    expect(advance(fed, 50 * MIN)).toMatchObject({ hunger: 0, dead: null });
    expect(advance(starving, 1).dead).toBe('hunger');
  });

  it('never gets lighter than its birth weight', () => {
    expect(play(child(), false)!.weight).toBe(5);
  });

  it('eggs do not eat', () => expect(feed(egg(), 'meal')).toBeNull());
});

describe('dirt and sickness', () => {
  it('a dirty floor leads to sickness, unless cleaned', () => {
    const dirty = advance(child(), 3 * HOUR);
    expect(dirty).toMatchObject({ poops: 1, sick: 0 });
    expect(advance(dirty, CARE.messToSick).sick).toBeGreaterThan(0);
    expect(advance(clean(dirty)!, CARE.messToSick).sick).toBe(0);
  });

  it('refuses food and games while sick, until two doses of medicine', () => {
    const sick = child({ hunger: 1, sick: 2 });
    expect([feed(sick, 'meal'), feed(sick, 'snack'), play(sick, true)]).toEqual([null, null, null]);
    const cured = giveMedicine(giveMedicine(sick)!)!;
    expect(cured.sick).toBe(0);
    expect(giveMedicine(cured)).toBeNull();
    expect(feed(cured, 'meal')).not.toBeNull();
  });

  it('dies if left untreated', () => {
    const sick = child({ sick: 2, clock: 0 });
    expect(advance(sick, 9 * HOUR).dead).toBeNull();
    expect(advance(sick, 2 * DAY).dead).not.toBeNull();
  });
});

describe('discipline', () => {
  const naughty = () => advance({ ...child(), timers: { ...egg().timers, mischief: 3 * HOUR - 1 } }, 1);

  it('calls for nothing now and then, and learns when scolded', () => {
    expect(needsAttention(child())).toBe(false);
    expect(needsAttention(naughty())).toBe(true);
    expect(scold(naughty())).toMatchObject({ discipline: 1, naughty: false, happiness: 4 });
  });

  it('stops by itself without counting as a mistake', () => {
    expect(advance(naughty(), CARE.tantrum)).toMatchObject({ naughty: false, discipline: 0, mistakes: 0 });
  });

  it('is only upset by an undeserved scolding', () => {
    expect(scold(child())).toMatchObject({ discipline: 0, happiness: 3 });
  });
});

describe('neglect', () => {
  it('counts one mistake for each hour of an ignored call', () => {
    const p = child({ hunger: 0, clock: NINE });
    expect(advance(p, CARE.ignoredCall - 1).mistakes).toBe(0);
    expect(advance(p, 3 * HOUR).mistakes).toBe(3);
  });

  it('survives a day left well cared for, but not two', () => {
    expect(advance(child(), DAY).dead).toBeNull();
    expect(advance(child(), 2 * DAY).dead).not.toBeNull();
  });

  it('stays as it was once dead', () => {
    const dead = advance(child(), 5 * DAY);
    expect(advance(dead, DAY)).toEqual(dead);
  });
});

describe('growing up', () => {
  /** Lives through a span with every need met each quarter of an hour. */
  const pamper = (p: Pet, time: number): Pet => {
    const step = 15 * MIN;
    for (let t = 0; t < time && !p.dead; t += step) {
      p = advance(p, step);
      if (p.dead) break;
      if (isAsleep(p)) {
        if (!p.lightsOff) p = toggleLights(p)!;
        continue;
      }
      if (p.naughty) p = scold(p)!;
      p = clean(p) ?? p;
      while (p.sick) p = giveMedicine(p)!;
      while (p.hunger < 4) p = feed(p, 'meal') ?? p;
      while (p.happiness < 4) p = play(p, true) ?? p;
    }
    return p;
  };

  it('perfect care leads to the best forms and a long life', () => {
    const teen = pamper(baby(), RULES.baby.lasts! + 3 * DAY);
    expect(teen).toMatchObject({ stage: 'teen', form: 'budling', mistakes: 0, discipline: 4 });
    const adult = pamper(teen, 3 * DAY);
    expect(adult).toMatchObject({ stage: 'adult', form: 'blossom', mistakes: 0 });
    expect(pamper(adult, LIFESPAN.blossom - DAY).dead).toBeNull();
    const old = pamper(adult, LIFESPAN.blossom);
    expect(old.dead).toBe('age');
    expect(age(old)).toBe(18);
  });

  it('chooses forms by care mistakes and discipline', () => {
    expect([nextTeen(0), nextTeen(15), nextTeen(16)]).toEqual(['budling', 'budling', 'bramble']);
    expect(nextAdult('budling', 4, 4)).toBe('blossom');
    expect(nextAdult('budling', 4, 3)).toBe('prickle');
    expect(nextAdult('budling', 11, 4)).toBe('morel');
    expect(nextAdult('bramble', 0, 4)).toBe('prickle');
    expect(nextAdult('bramble', 0, 0)).toBe('morel');
    expect(nextAdult('bramble', 25, 0)).toBe('thistle');
  });

  it('starts counting mistakes afresh at each stage', () => {
    const p = advance(child({ stageTime: 3 * DAY - 1, mistakes: 20, stageMistakes: 20 }), 1);
    expect(p).toMatchObject({ stage: 'teen', form: 'bramble', mistakes: 20, stageMistakes: 0 });
  });

  it('wakes properly if it outgrows its bedtime in the evening', () => {
    const p = advance(child({ clock: 20.5 * HOUR, lightsOff: true, stageTime: 3 * DAY - 1 }), 1);
    expect(p).toMatchObject({ stage: 'teen', lightsOff: false });
    expect(isAsleep(p)).toBe(false);
  });

  it('neglect shortens an adult life', () => {
    const adult = child({ stage: 'adult', form: 'thistle', stageTime: LIFESPAN.thistle - HOUR - 1 });
    expect(advance(adult, HOUR / 2).dead).toBeNull();
    expect(advance({ ...adult, stageMistakes: 1 }, 1).dead).toBe('age');
  });

  it.each([
    ['teen', 'budling'],
    ['adult', 'morel'],
  ] as const)('a well-kept %s survives a day alone at any hour, and time adds up', (stage, form) => {
    for (let hour = 0; hour < 24; hour++) {
      const start = child({ stage, form, clock: hour * HOUR });
      let small = start;
      for (let i = 0; i < 960; i++) small = advance(small, 90_000);
      expect(small.dead).toBeNull();
      expect(advance(start, DAY)).toEqual(small);
    }
  });
});

describe('save', () => {
  const NOW = 1_900_000_000_000;
  const read = (text: string | null) => decode(text, NOW, () => NINE);

  it('round-trips', () => {
    expect(read(encode(child(), 123))).toEqual({ version: 5, at: 123, pet: child(), link: LINK });
  });

  it.each([null, '', '{', 'null', '{"version":6}', encode(child({ hunger: 9 }), 1), encode(child({ stage: 'toString' as never }), 1),
    encode(child({ timers: {} as never }), 1), encode(child({ stage: 'teen' }), 1), encode(child({ id: 'x' }), 1),
    encode(child({ mate: 'morel' }), 1),
    encode(child({ stage: 'adult', form: 'budling' }), 1)])(
    'rejects %s',
    (text) => expect(read(text)).toBeNull(),
  );

  it('keeps a version 4 pet and its link, with the same new id on every device', () => {
    const { id, generation, parents, mate, visitors, ...pet } = child({ weight: 21 });
    const text = JSON.stringify({ version: 4, at: 123, pet, link: LINK });
    const s = read(text)!;
    expect(s).toMatchObject({ version: 5, link: LINK, pet: { ...pet, generation: 1, parents: null, mate: null, visitors: [] } });
    expect(s.pet.id).toMatch(/^[0-9a-z]{7}$/);
    expect(read(text)).toEqual(s);
    expect(read(encode(s.pet, 123))!.pet).toEqual(s.pet);
  });

  it('keeps a version 3 pet, as one never shared before', () => {
    const s = read(JSON.stringify({ version: 3, at: 123, pet: child() }))!;
    expect(s).toMatchObject({ version: 5, at: 123, pet: { ...child(), id: expect.stringMatching(/^[0-9a-z]{7}$/) }, link: { seen: [], fresh: false } });
    expect(read(JSON.stringify({ version: 3, at: 123, pet: egg() }))!.link.fresh).toBe(true);
  });

  it('keeps a version 2 pet, which can then grow up', () => {
    const { form, stageMistakes, ...pet } = child({ stageTime: 4 * DAY, mistakes: 2, weight: 20 });
    const s = read(JSON.stringify({ version: 2, at: 123, pet }))!;
    expect(s).toMatchObject({ version: 5, at: 123, pet: { ...pet, id: expect.any(String), form: null, stageMistakes: 2 } });
    expect(advance(s.pet, 1)).toMatchObject({ stage: 'teen', form: 'budling', weight: 20, dead: null });
  });

  it('keeps a version 1 pet alive, however long it was away', () => {
    const v1 = {
      version: 1,
      at: NOW - 10 * DAY,
      pet: { stage: 'child', stageTime: 5, life: DAY, hunger: 0, happiness: 0, weight: 12, sinceLoss: { hunger: 0, happiness: 0 } },
    };
    for (let hour = 0; hour < 24; hour++) {
      const s = decode(JSON.stringify(v1), NOW, () => hour * HOUR)!;
      const p = advance(s.pet, NOW - s.at);
      expect(p).toMatchObject({ stage: 'child', weight: 12, dead: null });
      expect(age(p)).toBe(11);
    }
  });
});
