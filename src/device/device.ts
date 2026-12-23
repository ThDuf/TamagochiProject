// The toy itself: three buttons, menus and what the dot screen shows.
// Still no DOM: it is given the time and returns a Frame.
import {
  advance, age, feed, MAX_HEARTS, needsAttention, newEgg, RULES,
  type Food, type Pet, type Stat,
} from '../core/pet';
import { Frame, HEIGHT, textWidth, WIDTH, type Sprite } from './frame';
import {
  BABY, BABY_EATING, CHILD, CHILD_EATING, EGG, EGG_CRACKED, FOOD,
  HEART_EMPTY, HEART_FULL, POINTER,
} from './sprites';

export type Button = 'A' | 'B' | 'C';
export type Icon = 'feed' | 'status';

const ICON_ORDER: readonly Icon[] = ['feed', 'status'];
const FOODS: readonly Food[] = ['meal', 'snack'];
const STATUS_PAGES = 3;

const BEAT = 500;
const BITE = 600;
const EATING_TIME = BITE * 4;
const REFUSING_TIME = BEAT * 3;
const HATCHING_SOON = 10_000;

type View =
  | { name: 'home' }
  | { name: 'clock' }
  | { name: 'food'; cursor: number }
  | { name: 'status'; page: number }
  | { name: 'eating'; food: Food; since: number }
  | { name: 'refusing'; since: number };

export class Device {
  selected: Icon | null = null;
  private view: View = { name: 'home' };

  /** `now` is wall-clock time in ms; `speed` makes the pet's time run faster. */
  constructor(
    public pet: Pet,
    private now: number,
    private readonly speed = 1,
  ) {}

  /** Catches up with the wall clock. A clock set backwards is simply ignored. */
  update(now: number): void {
    this.pet = advance(this.pet, Math.max(0, now - this.now) * this.speed);
    this.now = now;
    const v = this.view;
    if (v.name === 'eating' && ended(now, v.since, EATING_TIME)) this.view = { name: 'food', cursor: FOODS.indexOf(v.food) };
    if (v.name === 'refusing' && ended(now, v.since, REFUSING_TIME)) this.view = { name: 'food', cursor: 0 };
  }

  /** Takes over a newer state of the pet, as it was at time `at`. */
  sync(pet: Pet, at: number): void {
    this.pet = pet;
    this.now = at;
    if (pet.stage === 'egg') this.goHome();
  }

  reset(now: number): void {
    this.sync(newEgg(), now);
  }

  private goHome(): void {
    this.selected = null;
    this.view = { name: 'home' };
  }

  get attention(): boolean {
    return needsAttention(this.pet);
  }

  press(button: Button, now: number): void {
    this.update(now);
    const v = this.view;
    switch (v.name) {
      case 'home':
        if (button === 'A') this.selectNext();
        else if (button === 'C') this.selected = null;
        else if (this.selected === 'feed') this.view = { name: 'food', cursor: 0 };
        else if (this.selected === 'status') this.view = { name: 'status', page: 0 };
        else this.view = { name: 'clock' };
        break;
      case 'clock':
        this.view = { name: 'home' };
        break;
      case 'food':
        if (button === 'A') this.view = { name: 'food', cursor: (v.cursor + 1) % FOODS.length };
        else if (button === 'C') this.view = { name: 'home' };
        else this.serve(FOODS[v.cursor]!);
        break;
      case 'status':
        this.view = button === 'C' ? { name: 'home' } : { name: 'status', page: (v.page + 1) % STATUS_PAGES };
        break;
      case 'eating':
      case 'refusing':
        // C skips the animation; the food is already counted.
        if (button === 'C') this.view = { name: 'food', cursor: 0 };
        break;
    }
  }

  private selectNext(): void {
    if (this.pet.stage === 'egg') return;
    const i = this.selected === null ? 0 : ICON_ORDER.indexOf(this.selected) + 1;
    this.selected = ICON_ORDER[i] ?? null;
  }

  private serve(food: Food): void {
    const fed = feed(this.pet, food);
    if (fed) {
      this.pet = fed;
      this.view = { name: 'eating', food, since: this.now };
    } else {
      this.view = { name: 'refusing', since: this.now };
    }
  }

  /** The screen in words, for screen readers. */
  describe(): string {
    const { pet, view } = this;
    const hearts = (stat: Stat) => `${pet[stat]} of ${MAX_HEARTS} hearts`;
    switch (view.name) {
      case 'home':
        return pet.stage === 'egg' ? 'An egg, waiting to hatch' : `Your ${pet.stage} is wandering around`;
      case 'clock':
        return `Clock: ${clockText(this.now)}`;
      case 'food':
        return `Food menu: ${FOODS[view.cursor]} selected`;
      case 'status':
        return [
          `Age ${age(pet)}, weight ${pet.weight}`,
          `Hunger: ${hearts('hunger')}`,
          `Happiness: ${hearts('happiness')}`,
        ][view.page]!;
      case 'eating':
        return `Eating a ${view.food}`;
      case 'refusing':
        return 'Not hungry';
    }
  }

  draw(): Frame {
    const f = new Frame();
    const { pet, view, now } = this;
    const beat = Math.floor(now / BEAT);
    switch (view.name) {
      case 'home':
        this.drawHome(f, beat);
        break;
      case 'clock':
        centre(f, clockText(now), 5);
        break;
      case 'food':
        f.draw(POINTER, 1, 2 + view.cursor * 7);
        f.text('MEAL', 7, 2);
        f.text('SNACK', 7, 9);
        break;
      case 'status':
        if (view.page === 0) {
          f.text('AGE', 1, 2);
          right(f, String(age(pet)), 2);
          f.text('WT', 1, 9);
          right(f, String(pet.weight), 9);
        } else {
          const stat: Stat = view.page === 1 ? 'hunger' : 'happiness';
          centre(f, view.page === 1 ? 'HUNGRY' : 'HAPPY', 1);
          for (let i = 0; i < MAX_HEARTS; i++) f.draw(i < pet[stat] ? HEART_FULL : HEART_EMPTY, 3 + i * 7, 9);
        }
        break;
      case 'eating': {
        const t = Math.max(0, now - view.since);
        const food = FOOD[view.food][Math.floor(t / BITE)];
        if (food) f.draw(food, 5, HEIGHT - 7);
        const biting = food !== undefined && t % BITE < BITE / 2;
        const [open, shut] = pet.stage === 'baby' ? [BABY_EATING, BABY[0]] : [CHILD_EATING, CHILD[0]];
        stand(f, biting ? open : shut, 14);
        break;
      }
      case 'refusing': {
        const sprite = pet.stage === 'baby' ? BABY[0] : CHILD[0];
        stand(f, sprite, 11, Math.floor(Math.max(0, now - view.since) / 250) % 2 === 1);
        break;
      }
    }
    return f;
  }

  private drawHome(f: Frame, beat: number): void {
    const { pet } = this;
    if (pet.stage === 'egg') {
      const soon = RULES.egg.lasts! - pet.stageTime < HATCHING_SOON;
      // Rocks now and then, and constantly once it is about to hatch.
      const rocking = soon || beat % 8 < 2;
      stand(f, soon ? EGG_CRACKED : EGG, 10 + (rocking ? beat % 2 : 0));
      return;
    }
    const sprites = pet.stage === 'baby' ? BABY : CHILD;
    const width = pet.stage === 'baby' ? 8 : 10;
    const { x, goingRight } = wander(beat, WIDTH - width);
    stand(f, sprites[beat % 2]!, x, goingRight);
  }
}

const ended = (now: number, since: number, lasts: number) => now - since >= lasts || now < since;

/** A walk that depends only on the time: strolls between two edges, with pauses. */
function wander(beat: number, range: number): { x: number; goingRight: boolean } {
  // 12 beats per phrase: walk for 8, rest for 4.
  const steps = Math.floor(beat / 12) * 8 + Math.min(beat % 12, 8);
  const phase = steps % (range * 2);
  return phase < range ? { x: phase, goingRight: true } : { x: range * 2 - phase, goingRight: false };
}

/** Draws a sprite standing on the bottom edge. */
function stand(f: Frame, sprite: Sprite, x: number, flip = false): void {
  // Sprites may carry blank columns on the right; trim them so flipping stays in place.
  const width = Math.max(...sprite.map((r) => r.lastIndexOf('#') + 1));
  f.draw(sprite.map((r) => r.slice(0, width)), x, HEIGHT - sprite.length, flip);
}

function centre(f: Frame, text: string, y: number): void {
  f.text(text, Math.floor((WIDTH - textWidth(text)) / 2), y);
}

function right(f: Frame, text: string, y: number): void {
  f.text(text, WIDTH - 1 - textWidth(text), y);
}

function clockText(now: number): string {
  const d = new Date(now);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}
