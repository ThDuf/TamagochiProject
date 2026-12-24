// The rules of the pet. Pure functions only: no clock, DOM or storage here,
// so the same rules can be tested, and later ported to other hardware.

const SECOND = 1000;
const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const MAX_HEARTS = 4;
export const MAX_DISCIPLINE = 4;
export const MAX_POOPS = 4;
export const MIN_WEIGHT = 5;
export const MAX_WEIGHT = 99;
export const MEDICINE_DOSES = 2;

export type Stage = 'egg' | 'baby' | 'child' | 'teen' | 'adult';
/** What the pet grew into. Younger stages have a single form. */
export type TeenForm = 'budling' | 'bramble';
export type AdultForm = 'blossom' | 'prickle' | 'morel' | 'thistle';
export type Form = TeenForm | AdultForm;
export type Stat = 'hunger' | 'happiness';
export type Cause = 'hunger' | 'sickness' | 'age';

interface StageRules {
  /** How long the stage lasts, or null if that depends on the form. */
  lasts: number | null;
  next: Stage | null;
  /** Time to lose one heart, or null if the stage has no needs. */
  heartLoss: Record<Stat, number> | null;
  /** Time between poops. */
  poop: number | null;
  /** Times of day, or null if the stage never sleeps. */
  sleep: { bed: number; wake: number } | null;
  /** Time between calls for no reason, which call for a scolding. */
  mischief: number | null;
}

/** Everything below is awake time: needs stand still while the pet sleeps. */
export const RULES: Record<Stage, StageRules> = {
  egg: { lasts: 5 * MINUTE, next: 'baby', heartLoss: null, poop: null, sleep: null, mischief: null },
  baby: {
    lasts: 65 * MINUTE,
    next: 'child',
    heartLoss: { hunger: 5 * MINUTE, happiness: 7 * MINUTE },
    poop: 25 * MINUTE,
    sleep: null,
    mischief: null,
  },
  child: {
    lasts: 3 * DAY,
    next: 'teen',
    heartLoss: { hunger: 50 * MINUTE, happiness: 60 * MINUTE },
    poop: 3 * HOUR,
    sleep: { bed: 20 * HOUR, wake: 9 * HOUR },
    mischief: 3 * HOUR,
  },
  teen: {
    lasts: 3 * DAY,
    next: 'adult',
    heartLoss: { hunger: 70 * MINUTE, happiness: 80 * MINUTE },
    poop: 3 * HOUR,
    sleep: { bed: 21 * HOUR, wake: 9 * HOUR },
    mischief: 3 * HOUR,
  },
  adult: {
    lasts: null,
    next: null,
    heartLoss: { hunger: 90 * MINUTE, happiness: 100 * MINUTE },
    poop: 4 * HOUR,
    sleep: { bed: 22 * HOUR, wake: 8 * HOUR },
    mischief: null,
  },
};

/** How long each adult lives as an adult, if it is never neglected. */
export const LIFESPAN: Record<AdultForm, number> = {
  blossom: 12 * DAY,
  prickle: 10 * DAY,
  morel: 8 * DAY,
  thistle: 6 * DAY,
};
/** What each care mistake takes off an adult's life. */
const MISTAKE_COST = HOUR;

/**
 * Care mistakes made during the child or teen stage decide the next form. The limits
 * allow for an owner who looks in a few times a day, since the page cannot call them.
 */
export function nextTeen(mistakes: number): TeenForm {
  return mistakes <= 15 ? 'budling' : 'bramble';
}

export function nextAdult(teen: TeenForm, mistakes: number, discipline: number): AdultForm {
  if (teen === 'budling') {
    if (mistakes <= 4 && discipline >= MAX_DISCIPLINE) return 'blossom';
    return mistakes <= 10 ? 'prickle' : 'morel';
  }
  // A bad start can be made up for, though not entirely.
  if (mistakes <= 4 && discipline >= 3) return 'prickle';
  return mistakes <= 24 ? 'morel' : 'thistle';
}

export const CARE = {
  /** Every such stretch of an unanswered call is a care mistake; lights count once a night. */
  ignoredCall: 60 * MINUTE,
  /** Every so many care mistakes, the pet falls sick. */
  mistakesToSick: 8,
  /** A dirty floor makes the pet sick after this long. */
  messToSick: 3 * HOUR,
  /** Snacks not balanced by meals that make the pet sick. */
  sweetsToSick: 6,
  /** How long a call for no reason goes on. */
  tantrum: 60 * MINUTE,
  starvation: 12 * HOUR,
  untreatedSickness: 12 * HOUR,
};

const TIMERS = [
  'loseHunger', 'loseHappiness', 'poop', 'mess', 'hungerCall', 'happinessCall',
  'lightCall', 'starving', 'sickness', 'mischief', 'tantrum',
] as const;
export type Timer = (typeof TIMERS)[number];

export interface Pet {
  /** Seven letters or digits, to recognise it on visits. */
  id: string;
  /** 1 for an egg from nowhere, one more than its parent for a family egg. */
  generation: number;
  parents: readonly [AdultForm, AdultForm] | null;
  /** The visitor it had an egg with. The egg waits, and is the next one to hatch. */
  mate: AdultForm | null;
  /** Who came by lately, and when in the pet's life. */
  visitors: readonly { id: string; life: number }[];
  stage: Stage;
  /** Null until the teen stage. */
  form: Form | null;
  /** Time spent in the current stage. */
  stageTime: number;
  /** Time since hatching. */
  life: number;
  /** The pet's time of day, in ms since midnight. */
  clock: number;
  /** Full hearts, 0 to MAX_HEARTS. */
  hunger: number;
  happiness: number;
  weight: number;
  discipline: number;
  poops: number;
  /** Doses of medicine still needed; 0 when healthy. */
  sick: number;
  /** Calling for no reason. */
  naughty: boolean;
  lightsOff: boolean;
  /** Snacks not yet balanced by meals. */
  sweets: number;
  /** Care mistakes in the whole life, and in the current stage. */
  mistakes: number;
  stageMistakes: number;
  dead: Cause | null;
  timers: Record<Timer, number>;
}

export function noTimers(): Record<Timer, number> {
  return Object.fromEntries(TIMERS.map((t) => [t, 0])) as Record<Timer, number>;
}

/** `id` must be seven random letters or digits. */
export function newEgg(clock: number, id: string): Pet {
  return {
    id,
    generation: 1,
    parents: null,
    mate: null,
    visitors: [],
    stage: 'egg',
    form: null,
    stageTime: 0,
    life: 0,
    clock,
    hunger: 0,
    happiness: 0,
    weight: MIN_WEIGHT,
    discipline: 0,
    poops: 0,
    sick: 0,
    naughty: false,
    lightsOff: false,
    sweets: 0,
    mistakes: 0,
    stageMistakes: 0,
    dead: null,
    timers: noTimers(),
  };
}

/** The egg that comes after this pet: its own, if it had one. */
export function nextEgg(pet: Pet, clock: number, id: string): Pet {
  const egg = newEgg(clock, id);
  if (!pet.mate) return egg;
  return { ...egg, generation: pet.generation + 1, parents: [pet.form as AdultForm, pet.mate] };
}

export const copy = (pet: Pet): Pet => ({ ...pet, timers: { ...pet.timers } });

/** One year per day, as on the original toys. */
export const age = (pet: Pet): number => Math.floor(pet.life / DAY);

export function isAsleep(pet: Pet): boolean {
  const sleep = RULES[pet.stage].sleep;
  return !pet.dead && sleep !== null && (pet.clock >= sleep.bed || pet.clock < sleep.wake);
}

/** Awake, alive and hatched: able to eat, play or be scolded. */
export const isUp = (pet: Pet): boolean => pet.stage !== 'egg' && !pet.dead && !isAsleep(pet);

/** Whether the pet is calling. Dirt and sickness are for the owner to notice. */
export function needsAttention(pet: Pet): boolean {
  if (isAsleep(pet)) return !pet.lightsOff;
  return isUp(pet) && (pet.hunger === 0 || pet.happiness === 0 || pet.naughty);
}

// Time

/** The timers running right now, with the value at which each one fires. */
function running(p: Pet): Partial<Record<Timer, number>> {
  if (isAsleep(p)) {
    // Fires once, then waits at its limit until morning.
    const waiting = !p.lightsOff && p.timers.lightCall < CARE.ignoredCall;
    return waiting ? { lightCall: CARE.ignoredCall } : {};
  }
  const rules = RULES[p.stage];
  const t: Partial<Record<Timer, number>> = {};
  if (rules.heartLoss) {
    if (p.hunger > 0) t.loseHunger = rules.heartLoss.hunger;
    else {
      t.hungerCall = CARE.ignoredCall;
      t.starving = CARE.starvation;
    }
    if (p.happiness > 0) t.loseHappiness = rules.heartLoss.happiness;
    else t.happinessCall = CARE.ignoredCall;
  }
  if (rules.poop !== null && p.poops < MAX_POOPS) t.poop = rules.poop;
  if (p.sick > 0) t.sickness = CARE.untreatedSickness;
  else if (p.poops > 0) t.mess = CARE.messToSick;
  if (p.naughty) t.tantrum = CARE.tantrum;
  else if (
    rules.mischief !== null && p.discipline < MAX_DISCIPLINE &&
    p.hunger > 0 && p.happiness > 0 && p.sick === 0
  ) t.mischief = rules.mischief;
  return t;
}

function fallSick(p: Pet): void {
  if (p.sick === 0) p.sick = MEDICINE_DOSES;
}

function fire(p: Pet, timer: Timer): void {
  if (timer !== 'lightCall') p.timers[timer] = 0;
  switch (timer) {
    case 'loseHunger': p.hunger -= 1; break;
    case 'loseHappiness': p.happiness -= 1; break;
    case 'poop': p.poops += 1; break;
    case 'mess': fallSick(p); break;
    case 'starving': p.dead ??= 'hunger'; break;
    case 'sickness': p.dead ??= 'sickness'; break;
    case 'mischief': p.naughty = true; break;
    case 'tantrum': p.naughty = false; break;
    default:
      p.mistakes += 1;
      p.stageMistakes += 1;
      if (p.mistakes % CARE.mistakesToSick === 0) fallSick(p);
  }
}

/** Time until the pet next falls asleep or wakes up. */
function untilSleepChange(p: Pet): number {
  const sleep = RULES[p.stage].sleep;
  if (!sleep) return Infinity;
  const target = isAsleep(p) ? sleep.wake : sleep.bed;
  return (target - p.clock + DAY) % DAY || DAY;
}

function sleepChanged(p: Pet): void {
  if (isAsleep(p)) {
    p.naughty = false;
    p.timers.tantrum = 0;
  } else {
    p.lightsOff = false;
    p.timers.lightCall = 0;
  }
}

/** How long the current stage lasts for this pet. */
function stageLength(p: Pet): number {
  if (p.stage === 'adult') return LIFESPAN[p.form as AdultForm] - p.stageMistakes * MISTAKE_COST;
  return RULES[p.stage].lasts ?? Infinity;
}

function grow(p: Pet, next: Stage): void {
  const slept = isAsleep(p);
  if (p.stage === 'egg') {
    // Newborns arrive wanting care; those with parents have a head start.
    p.hunger = p.happiness = p.parents ? 2 : 1;
    p.discipline = p.parents ? 1 : 0;
  }
  if (next === 'teen') p.form = nextTeen(p.stageMistakes);
  if (next === 'adult') p.form = nextAdult(p.form as TeenForm, p.stageMistakes, p.discipline);
  p.stage = next;
  p.stageTime = 0;
  p.stageMistakes = 0;
  p.timers.loseHunger = p.timers.loseHappiness = p.timers.poop = 0;
  // Only children and teens misbehave; and bedtime gets later with age.
  if (RULES[next].mischief === null) p.naughty = false;
  if (isAsleep(p) !== slept) sleepChanged(p);
}

/**
 * Lets time pass. It jumps from one event to the next, so an hour passed in one
 * go (app closed) gives exactly the same pet as an hour of small steps (app open).
 */
export function advance(pet: Pet, elapsed: number): Pet {
  const p = copy(pet);
  let left = Math.max(0, elapsed);

  while (left > 0 && !p.dead) {
    const active = Object.entries(running(p)) as [Timer, number][];
    const sleepChange = untilSleepChange(p);

    let step = Math.min(left, sleepChange);
    step = Math.min(step, stageLength(p) - p.stageTime);
    for (const [timer, limit] of active) step = Math.min(step, limit - p.timers[timer]);
    step = Math.max(0, step);

    left -= step;
    p.stageTime += step;
    if (p.stage !== 'egg') p.life += step;
    p.clock = (p.clock + step) % DAY;
    for (const [timer] of active) p.timers[timer] += step;

    for (const [timer, limit] of active) if (p.timers[timer] >= limit) fire(p, timer);
    if (step === sleepChange) sleepChanged(p);
    if (!p.dead && p.stageTime >= stageLength(p)) {
      const { next } = RULES[p.stage];
      if (next) grow(p, next);
      else p.dead = 'age';
    }
  }
  return p;
}

/** Corrects the pet's clock, for daylight saving or a change of time zone. */
export function setClock(pet: Pet, clock: number): Pet {
  if (pet.clock === clock) return pet;
  const p = copy(pet);
  p.clock = clock;
  if (isAsleep(p) !== isAsleep(pet)) sleepChanged(p);
  return p;
}

// Care. Each returns the changed pet, or null if it refuses or there is nothing to do.

const gainWeight = (p: Pet, by: number) => {
  p.weight = Math.min(MAX_WEIGHT, Math.max(MIN_WEIGHT, p.weight + by));
};

export function cheerUp(p: Pet, hearts = 1): void {
  p.happiness = Math.min(MAX_HEARTS, p.happiness + hearts);
  p.timers.happinessCall = 0;
}

export type Food = 'meal' | 'snack';

export function feed(pet: Pet, food: Food): Pet | null {
  if (!isUp(pet) || pet.sick > 0) return null;
  const p = copy(pet);
  if (food === 'meal') {
    if (pet.hunger >= MAX_HEARTS) return null;
    p.hunger += 1;
    p.timers.hungerCall = p.timers.starving = 0;
    p.sweets = Math.max(0, p.sweets - 1);
    gainWeight(p, 1);
  } else {
    cheerUp(p);
    gainWeight(p, 2);
    p.sweets += 1;
    if (p.sweets >= CARE.sweetsToSick) {
      p.sweets = 0;
      fallSick(p);
    }
  }
  return p;
}

export const canPlay = (pet: Pet): boolean => isUp(pet) && pet.sick === 0;

/** A finished game: good exercise, and fun if won. A win is worth one heart, or two if flawless. */
export function play(pet: Pet, won: boolean, flawless = false): Pet | null {
  if (!canPlay(pet)) return null;
  const p = copy(pet);
  gainWeight(p, -1);
  if (won) cheerUp(p, flawless ? 2 : 1);
  return p;
}

export function clean(pet: Pet): Pet | null {
  if (pet.dead || pet.poops === 0) return null;
  const p = copy(pet);
  p.poops = 0;
  p.timers.mess = 0;
  return p;
}

export function giveMedicine(pet: Pet): Pet | null {
  if (pet.dead || pet.sick === 0) return null;
  const p = copy(pet);
  p.sick -= 1;
  if (p.sick === 0) p.timers.sickness = 0;
  return p;
}

export function toggleLights(pet: Pet): Pet | null {
  if (pet.dead || pet.stage === 'egg') return null;
  return { ...copy(pet), lightsOff: !pet.lightsOff };
}

/** Teaches manners if the pet was calling for nothing; otherwise it only hurts. */
export function scold(pet: Pet): Pet | null {
  if (!isUp(pet)) return null;
  const p = copy(pet);
  if (p.naughty) {
    p.naughty = false;
    p.timers.tantrum = 0;
    p.discipline = Math.min(MAX_DISCIPLINE, p.discipline + 1);
  } else if (p.happiness > 0) {
    p.happiness -= 1;
    if (p.happiness === 0) p.timers.loseHappiness = 0;
  }
  return p;
}
