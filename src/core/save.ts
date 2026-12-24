import {
  HOUR, DAY, MAX_DISCIPLINE, MAX_HEARTS, MAX_POOPS, MAX_WEIGHT, MEDICINE_DOSES, newEgg, noTimers, RULES,
  type Form, type Pet, type Stage,
} from './pet';
import { hash } from './visit';

/** Where this copy of the pet stands, for sharing it between devices. See sync.ts. */
export interface Link {
  /** Changes each time someone does something to the pet. Time passing does not count. */
  rev: string;
  /** Recent revs this device has shared or received, oldest first. Empty if it never has. */
  seen: string[];
  /** True until someone first cares for the pet: nothing is lost by replacing it. */
  fresh: boolean;
}

export interface Save {
  version: 5;
  /** Wall-clock time (ms) the pet was last brought up to date. */
  at: number;
  pet: Pet;
  link: Link;
}

type Family = 'id' | 'generation' | 'parents' | 'mate' | 'visitors';
type PetV3 = Omit<Pet, Family>;

/** Version 4 pets had no family and no visitors. */
interface SaveV4 {
  version: 4;
  at: number;
  pet: PetV3;
  link: Link;
}

/** Version 3 knew nothing of other devices. */
interface SaveV3 {
  version: 3;
  at: number;
  pet: PetV3;
}

/** Version 2 stopped growing at the child stage. */
interface SaveV2 {
  version: 2;
  at: number;
  pet: Omit<PetV3, 'form' | 'stageMistakes'>;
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

export const encode = (pet: Pet, at: number, link: Link): string =>
  JSON.stringify({ version: 5, at, pet, link } satisfies Save);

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

const isGrown = (s: any): boolean =>
  isCared(s) && FORMS[s.pet.stage as Stage].includes(s.pet.form) && isCount(s.pet.stageMistakes);

const isV3 = (s: any): s is SaveV3 => s?.version === 3 && isGrown(s);

const isRev = (v: unknown): boolean => typeof v === 'string' && v !== '';

const isLinked = (s: any): boolean =>
  isGrown(s) &&
  isRev(s.link?.rev) && Array.isArray(s.link.seen) && s.link.seen.every(isRev) && typeof s.link.fresh === 'boolean';

const isV4 = (s: any): s is SaveV4 => s?.version === 4 && isLinked(s);

const isId = (v: unknown): boolean => typeof v === 'string' && /^[0-9a-z]{7}$/.test(v);
const isAdult = (v: unknown): boolean => FORMS.adult.includes(v as Form);

const isV5 = (s: any): s is Save =>
  s?.version === 5 && isLinked(s) &&
  isId(s.pet.id) &&
  isCount(s.pet.generation) && s.pet.generation >= 1 &&
  (s.pet.parents === null ||
    (Array.isArray(s.pet.parents) && s.pet.parents.length === 2 && s.pet.parents.every(isAdult))) &&
  (s.pet.mate === null || (s.pet.stage === 'adult' && isAdult(s.pet.mate))) &&
  Array.isArray(s.pet.visitors) && s.pet.visitors.every((v: any) => isId(v?.id) && isTime(v?.life));

/** The longest absence the new neglect rules apply to for an old pet: too short to kill it. */
const V1_GRACE = 8 * HOUR;

function fromV1(s: SaveV1, now: number, timeOfDay: (at: number) => number): SaveV3 {
  const { sinceLoss, ...kept } = s.pet;
  const at = Math.max(s.at, now - V1_GRACE);
  const pet: PetV3 = {
    ...newEgg(timeOfDay(at), ''),
    ...kept,
    timers: { ...noTimers(), loseHunger: sinceLoss.hunger, loseHappiness: sinceLoss.happiness },
  };
  if (pet.stage !== 'egg') pet.life += at - s.at;
  return { version: 3, at, pet };
}

const fromV2 = (s: SaveV2): SaveV3 => ({
  version: 3,
  at: s.at,
  pet: { ...s.pet, form: null, stageMistakes: s.pet.mistakes },
});

const fromV3 = (s: SaveV3): SaveV4 => ({
  version: 4,
  at: s.at,
  pet: s.pet,
  link: { rev: `v3-${s.at}`, seen: [], fresh: s.pet.stage === 'egg' },
});

/** The id comes from the link, so that every device gives the pet the same one. */
const fromV4 = (s: SaveV4): Save => ({
  version: 5,
  at: s.at,
  link: s.link,
  pet: {
    ...s.pet,
    id: hash(s.link.rev).toString(36).padStart(7, '0').slice(-7),
    generation: 1,
    parents: null,
    mate: null,
    visitors: [],
  },
});

/**
 * Returns null for anything that is not a usable save.
 * `timeOfDay` gives the local time of day, in ms since midnight.
 */
export function decode(text: string | null, now: number, timeOfDay: (at: number) => number): Save | null {
  if (!text) return null;
  try {
    const s: unknown = JSON.parse(text);
    if (isV5(s)) return s;
    if (isV4(s)) return fromV4(s);
    if (isV3(s)) return fromV4(fromV3(s));
    if (isV2(s)) return fromV4(fromV3(fromV2(s)));
    return isV1(s) ? fromV4(fromV3(fromV1(s, now, timeOfDay))) : null;
  } catch {
    return null;
  }
}
