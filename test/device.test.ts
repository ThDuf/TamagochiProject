import { describe, expect, it } from 'vitest';
import { advance, newEgg, RULES } from '../src/core/pet';
import { Device, type Button } from '../src/device/device';

const T0 = new Date(2030, 0, 1, 9, 5).getTime();
const child = () => ({ ...advance(newEgg(), RULES.egg.lasts! + RULES.baby.lasts!), hunger: 2, happiness: 2 });
const press = (d: Device, keys: string, now = T0) => [...keys].forEach((k) => d.press(k as Button, now));

describe('buttons', () => {
  it('A cycles through the icons and back to none', () => {
    const d = new Device(child(), T0);
    const seen = [1, 2, 3].map(() => (press(d, 'A'), d.selected));
    expect(seen).toEqual(['feed', 'status', null]);
  });

  it('B with nothing selected shows the clock', () => {
    const d = new Device(newEgg(), T0);
    press(d, 'B');
    expect(d.describe()).toBe('Clock: 9:05');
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
    const d = new Device({ ...child(), hunger: 4 }, T0);
    press(d, 'ABB');
    expect(d.describe()).toBe('Not hungry');
  });

  it('shows the status pages', () => {
    const d = new Device(child(), T0);
    press(d, 'AAB');
    expect(d.describe()).toBe('Age 0, weight 5');
    press(d, 'B');
    expect(d.describe()).toBe('Hunger: 2 of 4 hearts');
    press(d, 'B');
    expect(d.describe()).toBe('Happiness: 2 of 4 hearts');
  });
});

describe('time', () => {
  it('catches up after an absence', () => {
    const d = new Device(newEgg(), T0);
    d.update(T0 + 6 * 60_000);
    expect(d.pet.stage).toBe('baby');
  });

  it('survives the clock going backwards', () => {
    const d = new Device(child(), T0);
    press(d, 'ABB');
    d.update(T0 - 1e9);
    expect(d.describe()).toMatch(/Food menu/);
    d.update(T0 - 1e9 + 1000);
    expect(d.pet.hunger).toBe(3);
  });
});
