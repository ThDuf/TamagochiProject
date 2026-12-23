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

export type Stage = 'egg' | 'baby' | 'child';
export type Stat = 'hunger' | 'happiness';
export type Cause = 'hunger' | 'sickness';

interface StageRules {
  /** How long the stage lasts, or null if nothing follows it yet. */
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
    lasts: null,
    next: null,
    heartLoss: { hunger: 50 * MINUTE, happiness: 60 * MINUTE },
    poop: 3 * HOUR,
    sleep: { bed: 20 * HOUR, wake: 9 * HOUR },
    mischief: 3 * HOUR,
  },
};

export const CARE = {
  /** A call left unanswered this long is a care mistake. */
  ignoredCall: 30 * MINUTE,
  /** Every so many care mistakes, the pet falls sick. */
  mistakesToSick: 3,
  /** A dirty floor makes the pet sick after this long. */
  messToSick: 3 * HOUR,
  /** Snacks not balanced by meals that make the pet sick. */
  sweetsToSick: 6,
  /** How long a call for no reason goes on. */
  tantrum: 20 * MINUTE,
  starvation: 12 * HOUR,
  untreatedSickness: 12 * HOUR,
};

const TIMERS = [
  'loseHunger', 'loseHappiness', 'poop', 'mess', 'hungerCall', 'happinessCall',
  'lightCall', 'starving', 'sickness', 'mischief', 'tantrum',
] as const;
export type Timer = (typeof TIMERS)[number];

export interface Pet {
  stage: Stage;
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
  /** Total care mistakes. Will decide what the pet grows into. */
  mistakes: number;
  dead: Cause | null;
  timers: Record<Timer, number>;
}

export function noTimers(): Record<Timer, number> {
  return Object.fromEntries(TIMERS.map((t) => [t, 0])) as Record<Timer, number>;
}

export function newEgg(clock: number): Pet {
  return {
    stage: 'egg',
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
    dead: null,
    timers: noTimers(),
  };
}

const copy = (pet: Pet): Pet => ({ ...pet, timers: { ...pet.timers } });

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
  if (isAsleep(p)) return p.lightsOff ? {} : once(p, 'lightCall', CARE.ignoredCall);
  const rules = RULES[p.stage];
  const t: Partial<Record<Timer, number>> = {};
  if (rules.heartLoss) {
    if (p.hunger > 0) t.loseHunger = rules.heartLoss.hunger;
    else {
      Object.assign(t, once(p, 'hungerCall', CARE.ignoredCall));
      t.starving = CARE.starvation;
    }
    if (p.happiness > 0) t.loseHappiness = rules.heartLoss.happiness;
    else Object.assign(t, once(p, 'happinessCall', CARE.ignoredCall));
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

/** A timer that fires once, then waits at its limit until an action resets it. */
const once = (p: Pet, timer: Timer, limit: number) => (p.timers[timer] < limit ? { [timer]: limit } : {});

function fallSick(p: Pet): void {
  if (p.sick === 0) p.sick = MEDICINE_DOSES;
}

function fire(p: Pet, timer: Timer): void {
  const isCall = timer === 'hungerCall' || timer === 'happinessCall' || timer === 'lightCall';
  if (!isCall) p.timers[timer] = 0;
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

function grow(p: Pet, next: Stage): void {
  if (p.stage === 'egg') {
    // Newborns arrive wanting care.
    p.hunger = 1;
    p.happiness = 1;
  }
  p.stage = next;
  p.stageTime = 0;
  p.timers.loseHunger = p.timers.loseHappiness = p.timers.poop = 0;
}

/**
 * Lets time pass. It jumps from one event to the next, so an hour passed in one
 * go (app closed) gives exactly the same pet as an hour of small steps (app open).
 */
export function advance(pet: Pet, elapsed: number): Pet {
  const p = copy(pet);
  let left = Math.max(0, elapsed);

  while (left > 0 && !p.dead) {
    const rules = RULES[p.stage];
    const active = Object.entries(running(p)) as [Timer, number][];
    const sleepChange = untilSleepChange(p);

    let step = Math.min(left, sleepChange);
    if (rules.lasts !== null) step = Math.min(step, rules.lasts - p.stageTime);
    for (const [timer, limit] of active) step = Math.min(step, limit - p.timers[timer]);
    step = Math.max(0, step);

    left -= step;
    p.stageTime += step;
    if (p.stage !== 'egg') p.life += step;
    p.clock = (p.clock + step) % DAY;
    for (const [timer] of active) p.timers[timer] += step;

    for (const [timer, limit] of active) if (p.timers[timer] >= limit) fire(p, timer);
    if (step === sleepChange) sleepChanged(p);
    if (!p.dead && rules.next && rules.lasts !== null && p.stageTime >= rules.lasts) grow(p, rules.next);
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

function cheerUp(p: Pet): void {
  p.happiness = Math.min(MAX_HEARTS, p.happiness + 1);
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

/** A finished game: good exercise, and fun if won. */
export function play(pet: Pet, won: boolean): Pet | null {
  if (!canPlay(pet)) return null;
  const p = copy(pet);
  gainWeight(p, -1);
  if (won) cheerUp(p);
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
