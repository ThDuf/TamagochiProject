import { MAX_HEARTS, MAX_WEIGHT, RULES, type Pet } from './pet';

export interface Save {
  version: 1;
  /** Wall-clock time (ms) the pet was last brought up to date. */
  at: number;
  pet: Pet;
}

export const encode = (pet: Pet, at: number): string =>
  JSON.stringify({ version: 1, at, pet } satisfies Save);

const inRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

const isHearts = (v: unknown): boolean => Number.isInteger(v) && inRange(v, 0, MAX_HEARTS);

/** Returns null for anything that is not a usable save. */
export function decode(text: string | null): Save | null {
  if (!text) return null;
  try {
    const s = JSON.parse(text);
    const p = s?.pet;
    const ok =
      s?.version === 1 &&
      inRange(s.at, 0, Infinity) &&
      typeof p?.stage === 'string' &&
      Object.hasOwn(RULES, p.stage) &&
      inRange(p.stageTime, 0, Infinity) &&
      inRange(p.life, 0, Infinity) &&
      isHearts(p.hunger) &&
      isHearts(p.happiness) &&
      inRange(p.weight, 0, MAX_WEIGHT) &&
      inRange(p.sinceLoss?.hunger, 0, Infinity) &&
      inRange(p.sinceLoss?.happiness, 0, Infinity);
    return ok ? (s as Save) : null;
  } catch {
    return null;
  }
}
