import {
  HOUR, DAY, MAX_DISCIPLINE, MAX_HEARTS, MAX_POOPS, MAX_WEIGHT, MEDICINE_DOSES, newEgg, noTimers, RULES,
  type Form, type Pet, type Stage,
} from './pet';

export interface Save {
  version: 3;
  /** Wall-clock time (ms) the pet was last brought up to date. */
  at: number;
  pet: Pet;
}

/** Version 2 stopped growing at the child stage. */
interface SaveV2 {
  version: 2;
  at: number;
  pet: Omit<Pet, 'form' | 'stageMistakes'>;
}

/** Version 1 had no neglect rules. */
interface SaveV1 {
  version: 1;
  at: number;
  pet: {
    stage: Stage;
    stageTime: number;
    life: number;
    hunger: number;
    happiness: number;
    weight: number;
    sinceLoss: { hunger: number; happiness: number };
  };
}

export const encode = (pet: Pet, at: number): string =>
  JSON.stringify({ version: 3, at, pet } satisfies Save);

const inRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isTime = (v: unknown): boolean => inRange(v, 0, Infinity);
const isCount = (v: unknown, max = Infinity): boolean => Number.isInteger(v) && inRange(v, 0, max);

const isCommon = (p: any): boolean =>
  typeof p?.stage === 'string' &&
  Object.hasOwn(RULES, p.stage) &&
  isTime(p.stageTime) &&
  isTime(p.life) &&
  isCount(p.hunger, MAX_HEARTS) &&
  isCount(p.happiness, MAX_HEARTS) &&
  isCount(p.weight, MAX_WEIGHT);

const isV1 = (s: any): s is SaveV1 =>
  s?.version === 1 && isTime(s.at) && isCommon(s.pet) &&
  isTime(s.pet.sinceLoss?.hunger) && isTime(s.pet.sinceLoss?.happiness);

const isCared = (s: any): boolean =>
  isTime(s.at) && isCommon(s.pet) &&
  inRange(s.pet.clock, 0, DAY) &&
  isCount(s.pet.discipline, MAX_DISCIPLINE) &&
  isCount(s.pet.poops, MAX_POOPS) &&
  isCount(s.pet.sick, MEDICINE_DOSES) &&
  isCount(s.pet.sweets) &&
  isCount(s.pet.mistakes) &&
  typeof s.pet.naughty === 'boolean' &&
  typeof s.pet.lightsOff === 'boolean' &&
  [null, 'hunger', 'sickness', 'age'].includes(s.pet.dead) &&
  Object.keys(noTimers()).every((t) => isTime(s.pet.timers?.[t]));

const isV2 = (s: any): s is SaveV2 => s?.version === 2 && isCared(s);

const FORMS: Record<Stage, readonly (Form | null)[]> = {
  egg: [null],
  baby: [null],
  child: [null],
  teen: ['budling', 'bramble'],
  adult: ['blossom', 'prickle', 'morel', 'thistle'],
};

const isV3 = (s: any): s is Save =>
  s?.version === 3 && isCared(s) && FORMS[s.pet.stage as Stage].includes(s.pet.form) && isCount(s.pet.stageMistakes);

/** The longest absence the new neglect rules apply to for an old pet: too short to kill it. */
const V1_GRACE = 8 * HOUR;

function fromV1(s: SaveV1, now: number, timeOfDay: (at: number) => number): Save {
  const { sinceLoss, ...kept } = s.pet;
  const at = Math.max(s.at, now - V1_GRACE);
  const pet: Pet = {
    ...newEgg(timeOfDay(at)),
    ...kept,
    timers: { ...noTimers(), loseHunger: sinceLoss.hunger, loseHappiness: sinceLoss.happiness },
  };
  if (pet.stage !== 'egg') pet.life += at - s.at;
  return { version: 3, at, pet };
}

const fromV2 = (s: SaveV2): Save => ({
  version: 3,
  at: s.at,
  pet: { ...s.pet, form: null, stageMistakes: s.pet.mistakes },
});

/**
 * Returns null for anything that is not a usable save.
 * `timeOfDay` gives the local time of day, in ms since midnight.
 */
export function decode(text: string | null, now: number, timeOfDay: (at: number) => number): Save | null {
  if (!text) return null;
  try {
    const s: unknown = JSON.parse(text);
    if (isV3(s)) return s;
    if (isV2(s)) return fromV2(s);
    return isV1(s) ? fromV1(s, now, timeOfDay) : null;
  } catch {
    return null;
  }
}
