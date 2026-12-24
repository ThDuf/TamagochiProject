// Visits between pets. The owners swap a short code that describes their pet; no server
// is involved, so each side lets the other's pet in on its own.
import { canPlay, cheerUp, copy, DAY, HOUR, type AdultForm, type Form, type Pet } from './pet';

export type Kind = 'baby' | 'child' | Form;
/** Order matters: codes refer to kinds by position. Only ever add at the end. */
const KINDS: readonly Kind[] = ['baby', 'child', 'budling', 'bramble', 'blossom', 'prickle', 'morel', 'thistle'];
const ADULTS: readonly Kind[] = ['blossom', 'prickle', 'morel', 'thistle'];

export interface Visitor {
  id: string;
  kind: Kind;
}

/** A code describes the pet as it was, so it does not last. */
const CODE_LASTS = 48 * HOUR;

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

const check = (body: string) => (hash(body) % 1296).toString(36).padStart(2, '0');

/** The code to give to a friend, or null if the pet cannot go out. `now` is wall-clock time. */
export function visitCode(pet: Pet, now: number): string | null {
  if (pet.stage === 'egg' || pet.dead || pet.sick > 0) return null;
  const kind = pet.form ?? (pet.stage as Kind);
  const body = ['1', KINDS.indexOf(kind).toString(36), pet.id, Math.floor(now / HOUR).toString(36)].join('-');
  return `visit-${body}-${check(body)}`;
}

/** Finds a code in what was pasted, be it the code alone, a link or a whole message. */
export function readCode(text: string, now: number): Visitor | 'invalid' | 'expired' {
  const m = /visit-((1)-([0-9a-z])-([0-9a-z]{7})-([0-9a-z]+))-([0-9a-z]{2})(?![0-9a-z])/.exec(text.toLowerCase());
  const kind = m && KINDS[parseInt(m[3]!, 36)];
  if (!m || !kind || check(m[1]!) !== m[6]) return 'invalid';
  const age = now - parseInt(m[5]!, 36) * HOUR;
  if (age < -2 * HOUR) return 'invalid';
  return age > CODE_LASTS ? 'expired' : { id: m[4]!, kind };
}

export type Refusal = 'self' | 'busy' | 'again';

/** Lets a visitor in. A visit cheers the pet up; two adults also have an egg, if there is none yet. */
export function visit(pet: Pet, visitor: Visitor): { pet: Pet; egg: boolean } | Refusal {
  if (visitor.id === pet.id) return 'self';
  if (!canPlay(pet)) return 'busy';
  const recent = pet.visitors.filter((v) => pet.life - v.life < DAY);
  if (recent.some((v) => v.id === visitor.id)) return 'again';
  const p = copy(pet);
  p.visitors = [...recent, { id: visitor.id, life: pet.life }];
  cheerUp(p);
  const egg = p.stage === 'adult' && ADULTS.includes(visitor.kind) && p.mate === null;
  if (egg) p.mate = visitor.kind as AdultForm;
  return { pet: p, egg };
}
