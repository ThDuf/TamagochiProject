import { describe, expect, it } from 'vitest';
import { advance, HOUR, RULES, newEgg, type Pet } from '../src/core/pet';
import { Device, timeOfDay, type Button } from '../src/device/device';

const at = (h: number, m = 0) => new Date(2030, 0, 1, h, m).getTime();
const T0 = at(10, 5);
const egg = () => newEgg(timeOfDay(T0));
const child = (over: Partial<Pet> = {}): Pet => ({ ...egg(), stage: 'child', hunger: 2, happiness: 2, ...over });
const press = (d: Device, keys: string, now = T0) => [...keys].forEach((k) => d.press(k as Button, now));
const select = (d: Device, icon: string) => {
  for (let i = 0; i < 8 && d.selected !== icon; i++) press(d, 'A');
};

describe('buttons', () => {
  it('A cycles through the icons and back to none', () => {
    const d = new Device(child(), T0);
    const seen = Array.from({ length: 8 }, () => (press(d, 'A'), d.selected));
    expect(seen).toEqual(['feed', 'light', 'play', 'medicine', 'clean', 'status', 'scold', null]);
  });

  it('B with nothing selected shows the clock', () => {
    const d = new Device(egg(), T0);
    press(d, 'B');
    expect(d.describe()).toBe('Clock: 10:05');
    press(d, 'C');
    expect(d.describe()).toMatch(/egg/);
  });

  it('serves a meal, then a snack, once each', () => {
    const d = new Device(child(), T0);
    press(d, 'ABBBB'); // extra presses while eating must not serve again
    expect(d.pet).toMatchObject({ hunger: 3, happiness: 2 });
    expect(d.describe()).toBe('Eating a meal');
    press(d, 'CAB');
    expect(d.pet).toMatchObject({ hunger: 3, happiness: 3 });
    d.update(T0 + 5000);
    expect(d.describe()).toBe('Food menu: snack selected');
  });

  it('a full pet refuses a meal', () => {
    const d = new Device(child({ hunger: 4 }), T0);
    press(d, 'ABB');
    expect(d.describe()).toBe('It refuses');
  });

  it('shows the status pages', () => {
    const d = new Device(child(), T0);
    select(d, 'status');
    press(d, 'B');
    expect(d.describe()).toBe('Age 0, weight 5');
    press(d, 'B');
    expect(d.describe()).toBe('Hunger: 2 of 4 hearts');
    press(d, 'B');
    expect(d.describe()).toBe('Happiness: 2 of 4 hearts');
    press(d, 'B');
    expect(d.describe()).toBe('Manners: 0 of 4');
  });
});

describe('time', () => {
  it('catches up after an absence', () => {
    const d = new Device(egg(), T0);
    d.update(T0 + 6 * 60_000);
    expect(d.pet.stage).toBe('baby');
  });

  it('survives the clock going backwards', () => {
    const d = new Device(child(), T0);
    press(d, 'ABB');
    d.update(T0 - 24 * HOUR);
    expect(d.describe()).toMatch(/Food menu/);
    d.update(T0 - 24 * HOUR + 1000);
    expect(d.pet.hunger).toBe(3);
  });
});

describe('game', () => {
  const playGame = (guesses: string) => {
    const d = new Device(child({ weight: 9 }), T0, 1, () => 0); // always looks left
    select(d, 'play');
    press(d, 'B');
    [...guesses].forEach((g) => press(d, g + 'C'));
    return d;
  };

  it('three right guesses out of five win a heart and burn weight', () => {
    const d = playGame('AAABB');
    expect(d.describe()).toBe('You win, 3 to 2');
    expect(d.pet).toMatchObject({ happiness: 3, weight: 8 });
  });

  it('losing still burns weight, without the heart', () => {
    const d = playGame('AABBB');
    expect(d.describe()).toBe('You lose, 2 to 3');
    expect(d.pet).toMatchObject({ happiness: 2, weight: 8 });
  });

  it('stopping halfway changes nothing', () => {
    const d = playGame('AAA');
    press(d, 'C');
    expect(d.describe()).toMatch(/wandering/);
    expect(d.pet).toMatchObject({ happiness: 2, weight: 9 });
  });
});

describe('care', () => {
  it('cleans, treats and scolds', () => {
    const d = new Device(child({ poops: 3, sick: 2, naughty: true }), T0);
    select(d, 'clean');
    press(d, 'BC');
    expect(d.pet.poops).toBe(0);
    select(d, 'medicine');
    press(d, 'BCBC');
    expect(d.pet.sick).toBe(0);
    select(d, 'scold');
    press(d, 'B');
    expect(d.pet).toMatchObject({ discipline: 1, naughty: false });
  });

  it('closes the food menu at bedtime and then only allows quiet things', () => {
    const d = new Device(child({ hunger: 4, happiness: 4, clock: 19.99 * HOUR }), at(19, 59));
    press(d, 'AB', at(19, 59));
    d.update(at(20, 1));
    expect(d.describe()).toMatch(/asleep/);
    press(d, 'AB', at(20, 1)); // food: nothing happens
    expect(d.describe()).toMatch(/asleep/);
    press(d, 'AB', at(20, 1)); // lights
    expect(d.attention).toBe(false);
    d.update(at(33, 1));
    expect(d.pet.lightsOff).toBe(false);
  });

  it('shows a memorial, and starts again only after a second press', () => {
    const d = new Device(advance(child(), 48 * HOUR), T0);
    expect(d.describe()).toMatch(/died of/);
    press(d, 'B');
    expect(d.pet.dead).not.toBeNull();
    press(d, 'B');
    expect(d.pet).toMatchObject({ stage: 'egg', dead: null });
  });
});

describe('growing up', () => {
  const nearlyTeen = () => child({ stageTime: RULES.child.lasts! - 1000 });

  it('shows the change, then goes home', () => {
    const d = new Device(nearlyTeen(), T0);
    d.update(T0 + 1000);
    expect(d.describe()).toBe('It is growing into a Budling');
    d.update(T0 + 6000);
    expect(d.describe()).toBe('Your Budling is wandering around');
  });

  it('does not interrupt a game', () => {
    const d = new Device(nearlyTeen(), T0);
    select(d, 'play');
    press(d, 'B');
    d.update(T0 + 1000);
    expect(d.describe()).toMatch(/Round 1/);
  });
});
