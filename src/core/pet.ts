// The rules of the pet. Pure functions only: no clock, DOM or storage here,
// so the same rules can be tested, and later ported to other hardware.

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const MAX_HEARTS = 4;
export const MAX_WEIGHT = 99;

export type Stage = 'egg' | 'baby' | 'child';
export type Stat = 'hunger' | 'happiness';

interface StageRules {
  /** How long the stage lasts, or null if nothing follows it yet. */
  lasts: number | null;
  next: Stage | null;
  /** Time to lose one heart, or null if the stage has no needs. */
  heartLoss: Record<Stat, number> | null;
}

export const RULES: Record<Stage, StageRules> = {
  egg: { lasts: 5 * MINUTE, next: 'baby', heartLoss: null },
  baby: {
    lasts: 65 * MINUTE,
    next: 'child',
    heartLoss: { hunger: 5 * MINUTE, happiness: 7 * MINUTE },
  },
  child: {
    lasts: null,
    next: null,
    heartLoss: { hunger: 50 * MINUTE, happiness: 60 * MINUTE },
  },
};

export interface Pet {
  stage: Stage;
  /** Time spent in the current stage. */
  stageTime: number;
  /** Time since hatching. */
  life: number;
  /** Full hearts, 0 to MAX_HEARTS. */
  hunger: number;
  happiness: number;
  weight: number;
  /** Time since each stat last lost a heart. Stays at 0 while the stat is empty. */
  sinceLoss: Record<Stat, number>;
}

export function newEgg(): Pet {
  return {
    stage: 'egg',
    stageTime: 0,
    life: 0,
    hunger: 0,
    happiness: 0,
    weight: 5,
    sinceLoss: { hunger: 0, happiness: 0 },
  };
}

/** One year per day, as on the original toys. */
export const age = (pet: Pet): number => Math.floor(pet.life / DAY);

export const needsAttention = (pet: Pet): boolean =>
  pet.stage !== 'egg' && (pet.hunger === 0 || pet.happiness === 0);

const STATS: readonly Stat[] = ['hunger', 'happiness'];

/**
 * Lets time pass. It jumps from one event to the next, so an hour passed in one
 * go (app closed) gives exactly the same pet as an hour of small steps (app open).
 */
export function advance(pet: Pet, elapsed: number): Pet {
  const p: Pet = { ...pet, sinceLoss: { ...pet.sinceLoss } };
  let left = Math.max(0, elapsed);

  while (left > 0) {
    const rules = RULES[p.stage];
    let step = left;
    if (rules.lasts !== null) step = Math.min(step, rules.lasts - p.stageTime);
    if (rules.heartLoss) {
      for (const stat of STATS) {
        if (p[stat] > 0) step = Math.min(step, rules.heartLoss[stat] - p.sinceLoss[stat]);
      }
    }
    step = Math.max(0, step);
    left -= step;

    p.stageTime += step;
    if (rules.heartLoss) {
      p.life += step;
      for (const stat of STATS) {
        if (p[stat] === 0) continue;
        p.sinceLoss[stat] += step;
        if (p.sinceLoss[stat] >= rules.heartLoss[stat]) {
          p[stat] -= 1;
          p.sinceLoss[stat] = 0;
        }
      }
    }

    if (rules.next && rules.lasts !== null && p.stageTime >= rules.lasts) {
      p.stage = rules.next;
      p.stageTime = 0;
      p.sinceLoss = { hunger: 0, happiness: 0 };
      if (rules.heartLoss === null) {
        // Newborns arrive wanting care.
        p.hunger = 1;
        p.happiness = 1;
      }
    }
  }
  return p;
}

export type Food = 'meal' | 'snack';

/** Returns the fed pet, or null if it refuses. */
export function feed(pet: Pet, food: Food): Pet | null {
  if (pet.stage === 'egg') return null;
  if (food === 'meal') {
    if (pet.hunger >= MAX_HEARTS) return null;
    return { ...pet, hunger: pet.hunger + 1, weight: Math.min(MAX_WEIGHT, pet.weight + 1) };
  }
  return {
    ...pet,
    happiness: Math.min(MAX_HEARTS, pet.happiness + 1),
    weight: Math.min(MAX_WEIGHT, pet.weight + 2),
  };
}
