// The toy itself: three buttons, menus and what the dot screen shows.
// Still no DOM: it is given the time and returns a Frame.
import {
  advance, age, canPlay, clean, DAY, feed, giveMedicine, isAsleep, isUp, MAX_DISCIPLINE, MAX_HEARTS, MAX_POOPS,
  needsAttention, nextEgg, play, RULES, scold, setClock, toggleLights,
  type Food, type Pet, type Stat,
} from '../core/pet';
import { visit, type Kind, type Refusal, type Visitor } from '../core/visit';
import { Frame, HEIGHT, textWidth, WIDTH, type Sprite } from './frame';
import {
  CROSS, EGG, EGG_CRACKED, EGG_FAMILY, EGG_SMALL, FOOD, GLOOM, GRAVE, HEART_EMPTY, HEART_FULL, LOOKS, POINTER, POOP, SHOUT, SKULL, STAR, SYRINGE, WAVE, ZZZ,
  type Look,
} from './sprites';

export type Button = 'A' | 'B' | 'C';

export const ICON_ORDER = ['feed', 'light', 'play', 'medicine', 'clean', 'status', 'scold'] as const;
export type Icon = (typeof ICON_ORDER)[number];

const ICON_NAMES: Record<Icon, string> = {
  feed: 'food', light: 'lights', play: 'play', medicine: 'medicine',
  clean: 'clean', status: 'health', scold: 'scold',
};
const FOODS: readonly Food[] = ['meal', 'snack'];
const GAMES = ['look', 'copy'] as const;
const STATUS_PAGES = 5;

const BEAT = 500;
const BITE = 600;
const EATING_TIME = BITE * 4;
const REACTION_TIME = BEAT * 3;
const HATCHING_SOON = 10_000;
const GROWING_TIME = 4000;

const ROUNDS = 5;
const REVEAL_TIME = 1200;
const SCORE_TIME = 2500;

/** The copying game: the first round has this many moves, and each round adds one. */
const FIRST_MOVES = 3;
const LEAD_IN = 900;
const MOVE_TIME = 650;
/** How much of a move is spent looking; the rest is a pause that tells two equal moves apart. */
const LOOK_TIME = 450;
const ECHO_TIME = 250;

const VISIT_TIME = 9000;

type Side = 'left' | 'right';
type Reaction = 'no' | 'happy' | 'sad' | 'scolded' | 'medicine' | 'flush';

type View =
  | { name: 'home' }
  | { name: 'clock' }
  | { name: 'food'; cursor: number }
  | { name: 'status'; page: number }
  | { name: 'eating'; food: Food; since: number }
  | { name: 'reaction'; kind: Reaction; since: number; next: View; poops: number }
  | { name: 'guess'; round: number; wins: number }
  | { name: 'reveal'; round: number; wins: number; side: Side; right: boolean; since: number }
  | { name: 'score'; wins: number; since: number }
  | { name: 'games'; cursor: number }
  | { name: 'show'; moves: readonly Side[]; round: number; since: number }
  | { name: 'repeat'; moves: readonly Side[]; round: number; done: number; since: number }
  | { name: 'visit'; kind: Kind; egg: boolean; since: number }
  | { name: 'growing'; from: Sprite; since: number }
  | { name: 'memorial' };

const HOME: View = { name: 'home' };
/** Views that need the pet awake. */
const UP_ONLY: readonly View['name'][] = ['food', 'eating', 'guess', 'reveal', 'score', 'growing', 'games', 'show', 'repeat', 'visit'];

/** Local time of day, in ms since midnight. */
export function timeOfDay(at: number): number {
  const d = new Date(at);
  return ((d.getHours() * 60 + d.getMinutes()) * 60 + d.getSeconds()) * 1000 + d.getMilliseconds();
}

/** A random pet id. */
export const newId = (random: () => number = Math.random): string =>
  Array.from({ length: 7 }, () => Math.floor(random() * 36).toString(36)).join('');

export class Device {
  selected: Icon | null = null;
  private view: View = HOME;

  /** `now` is wall-clock time in ms; `speed` makes the pet's time run faster. */
  constructor(
    public pet: Pet,
    private now: number,
    private readonly speed = 1,
    private readonly random: () => number = Math.random,
  ) {}

  /** Catches up with the wall clock. A clock set backwards is simply ignored. */
  update(now: number): void {
    const before = this.pet;
    this.pet = advance(this.pet, Math.max(0, now - this.now) * this.speed);
    // At normal speed the pet lives on local time; sped up, it has days of its own.
    if (this.speed === 1 && !this.pet.dead) this.pet = setClock(this.pet, timeOfDay(now));
    this.now = now;
    this.leaveImpossibleView();
    // Shown even if it grew while the app was closed, but never over a menu or a game.
    if (this.pet.stage !== before.stage && isUp(this.pet) && this.view.name === 'home') {
      this.view = { name: 'growing', from: before.stage === 'egg' ? EGG_CRACKED : lookOf(before).idle[0], since: now };
    }

    const v = this.view;
    if (v.name === 'growing' && ended(now, v.since, GROWING_TIME)) this.view = HOME;
    if (v.name === 'eating' && ended(now, v.since, EATING_TIME)) this.view = { name: 'food', cursor: FOODS.indexOf(v.food) };
    if (v.name === 'reaction' && ended(now, v.since, REACTION_TIME)) this.view = v.next;
    if (v.name === 'reveal' && ended(now, v.since, REVEAL_TIME)) this.view = this.afterReveal(v);
    if (v.name === 'score' && ended(now, v.since, SCORE_TIME)) this.view = HOME;
    if (v.name === 'show' && ended(now, v.since, showTime(v.round))) {
      this.view = { name: 'repeat', moves: v.moves, round: v.round, done: 0, since: now };
    }
    if (v.name === 'visit' && ended(now, v.since, VISIT_TIME)) this.view = HOME;
  }

  /** Takes over a newer state of the pet, as it was at time `at`. */
  sync(pet: Pet, at: number): void {
    this.pet = pet;
    this.now = at;
    if (pet.stage === 'egg') this.goHome();
    this.leaveImpossibleView();
  }

  reset(now: number): void {
    this.sync(nextEgg(this.pet, timeOfDay(now), newId(this.random)), now);
  }

  private goHome(): void {
    this.selected = null;
    this.view = HOME;
  }

  private leaveImpossibleView(): void {
    const { name } = this.view;
    if (this.pet.dead) {
      if (this.selected || (name !== 'home' && name !== 'memorial')) this.goHome();
    } else if (name === 'memorial' || (isAsleep(this.pet) && UP_ONLY.includes(name))) {
      this.goHome();
    }
  }

  /** Lets a friend's pet in, or says why not. */
  welcome(visitor: Visitor, now: number): Refusal | null {
    this.update(now);
    const result = visit(this.pet, visitor);
    if (typeof result === 'string') return result;
    this.pet = result.pet;
    this.selected = null;
    this.view = { name: 'visit', kind: visitor.kind, egg: result.egg, since: now };
    return null;
  }

  get attention(): boolean {
    return needsAttention(this.pet);
  }

  // Buttons

  press(button: Button, now: number): void {
    this.update(now);
    const v = this.view;
    switch (v.name) {
      case 'home':
        if (this.pet.dead) {
          if (button !== 'C') this.view = { name: 'memorial' };
        } else if (button === 'A') this.selectNext();
        else if (button === 'C') this.selected = null;
        else if (this.selected) this.open(this.selected);
        else this.view = { name: 'clock' };
        break;
      case 'memorial':
        if (button === 'B') this.reset(now);
        else this.view = HOME;
        break;
      case 'clock':
        this.view = HOME;
        break;
      case 'food':
        if (button === 'A') this.view = { name: 'food', cursor: (v.cursor + 1) % FOODS.length };
        else if (button === 'C') this.view = HOME;
        else this.serve(FOODS[v.cursor]!);
        break;
      case 'status':
        this.view = button === 'C' ? HOME : { name: 'status', page: (v.page + 1) % STATUS_PAGES };
        break;
      case 'guess':
        if (button === 'C') this.view = HOME;
        else this.guess(v, button === 'A' ? 'left' : 'right');
        break;
      // C skips an animation; what it shows has already counted.
      case 'eating':
        if (button === 'C') this.view = { name: 'food', cursor: FOODS.indexOf(v.food) };
        break;
      case 'reaction':
        if (button === 'C') this.view = v.next;
        break;
      case 'reveal':
        if (button === 'C') this.view = this.afterReveal(v);
        break;
      case 'score':
      case 'growing':
      case 'visit':
        if (button === 'C') this.view = HOME;
        break;
      case 'games':
        if (button === 'A') this.view = { name: 'games', cursor: (v.cursor + 1) % GAMES.length };
        else if (button === 'C') this.view = HOME;
        else if (GAMES[v.cursor] === 'look') this.view = { name: 'guess', round: 1, wins: 0 };
        else {
          const moves = Array.from({ length: FIRST_MOVES + ROUNDS - 1 }, () => this.randomSide());
          this.view = { name: 'show', moves, round: 1, since: now };
        }
        break;
      case 'show':
        if (button === 'C') this.stopCopying(v.round - 1);
        break;
      case 'repeat':
        if (button === 'C') this.stopCopying(v.round - 1);
        else this.copyMove(v, button === 'A' ? 'left' : 'right');
        break;
    }
  }

  private selectNext(): void {
    if (this.pet.stage === 'egg') return;
    const i = this.selected === null ? 0 : ICON_ORDER.indexOf(this.selected) + 1;
    this.selected = ICON_ORDER[i] ?? null;
  }

  /** Whether the selected icon can do anything right now. */
  private canOpen(icon: Icon): boolean {
    return isUp(this.pet) || !(icon === 'feed' || icon === 'play' || icon === 'scold');
  }

  private open(icon: Icon): void {
    if (!this.canOpen(icon)) return;
    const { pet } = this;
    switch (icon) {
      case 'feed':
        this.view = { name: 'food', cursor: 0 };
        break;
      case 'status':
        this.view = { name: 'status', page: 0 };
        break;
      case 'light':
        this.pet = toggleLights(pet) ?? pet;
        break;
      case 'play':
        if (canPlay(pet)) this.view = { name: 'games', cursor: 0 };
        else this.react('no');
        break;
      case 'medicine': {
        const treated = giveMedicine(pet);
        this.pet = treated ?? pet;
        if (treated) this.react(treated.sick === 0 && isUp(treated) ? 'happy' : 'medicine');
        else if (isUp(pet)) this.react('no');
        break;
      }
      case 'clean':
        this.react('flush');
        this.pet = clean(pet) ?? pet;
        break;
      case 'scold':
        this.pet = scold(pet) ?? pet;
        this.react(pet.naughty ? 'scolded' : 'sad');
        break;
    }
  }

  private react(kind: Reaction, next: View = HOME): void {
    this.view = { name: 'reaction', kind, since: this.now, next, poops: this.pet.poops };
  }

  private serve(food: Food): void {
    const fed = feed(this.pet, food);
    if (fed) {
      this.pet = fed;
      this.view = { name: 'eating', food, since: this.now };
    } else {
      this.react('no', { name: 'food', cursor: FOODS.indexOf(food) });
    }
  }

  private randomSide(): Side {
    return this.random() < 0.5 ? 'left' : 'right';
  }

  private finishGame(wins: number): void {
    this.pet = play(this.pet, isWin(wins), wins === ROUNDS) ?? this.pet;
    this.view = { name: 'score', wins, since: this.now };
  }

  // First game: guess which way the pet will look, best of five.

  private guess(v: { round: number; wins: number }, guess: Side): void {
    const side = this.randomSide();
    const right = guess === side;
    const wins = v.wins + (right ? 1 : 0);
    this.view = { name: 'reveal', round: v.round, wins, side, right, since: this.now };
    if (v.round === ROUNDS) this.pet = play(this.pet, isWin(wins)) ?? this.pet;
  }

  private afterReveal(v: { round: number; wins: number }): View {
    return v.round < ROUNDS
      ? { name: 'guess', round: v.round + 1, wins: v.wins }
      : { name: 'score', wins: v.wins, since: this.now };
  }

  // Second game: watch the pet's moves, then copy them. One slip ends it.

  private copyMove(v: { moves: readonly Side[]; round: number; done: number }, side: Side): void {
    const { moves, round } = v;
    if (moves[v.done] !== side) return this.finishGame(round - 1);
    const done = v.done + 1;
    if (done < movesIn(round)) this.view = { name: 'repeat', moves, round, done, since: this.now };
    else if (round < ROUNDS) this.view = { name: 'show', moves, round: round + 1, since: this.now };
    else this.finishGame(ROUNDS);
  }

  /** Stopping keeps a game already won; otherwise it never happened. */
  private stopCopying(wins: number): void {
    if (isWin(wins)) this.finishGame(wins);
    else this.view = HOME;
  }

  // Words

  /** What each button does right now; empty if nothing. */
  hints(): Record<Button, string> {
    const { pet, view } = this;
    switch (view.name) {
      case 'home':
        if (pet.dead) return { A: '', B: 'remember', C: '' };
        if (pet.stage === 'egg') return { A: '', B: 'clock', C: '' };
        if (!this.selected) return { A: 'choose', B: 'clock', C: '' };
        return { A: 'next', B: this.canOpen(this.selected) ? ICON_NAMES[this.selected] : 'asleep', C: 'cancel' };
      case 'memorial':
        return { A: '', B: 'new egg', C: 'back' };
      case 'clock':
        return { A: '', B: '', C: 'back' };
      case 'food':
        return { A: 'next', B: 'give', C: 'back' };
      case 'status':
        return { A: 'next', B: '', C: 'back' };
      case 'games':
        return { A: 'next', B: 'play', C: 'back' };
      case 'show':
        return { A: '', B: 'watch', C: 'stop' };
      case 'repeat':
        return { A: 'left', B: 'right', C: 'stop' };
      case 'guess':
        return { A: 'guess left', B: 'guess right', C: 'stop' };
      default:
        return { A: '', B: '', C: 'skip' };
    }
  }

  /** The screen in words, for screen readers. */
  describe(): string {
    const { pet, view } = this;
    const hearts = (stat: Stat) => `${pet[stat]} of ${MAX_HEARTS} hearts`;
    switch (view.name) {
      case 'home': {
        if (pet.dead) return `Your pet has died of ${pet.dead === 'age' ? 'old age' : pet.dead}`;
        if (pet.stage === 'egg') {
          return pet.parents
            ? `The egg of ${capital(pet.parents[0])} and ${capital(pet.parents[1])}, waiting to hatch`
            : 'An egg, waiting to hatch';
        }
        const facts = [];
        const who = `Your ${nameOf(pet)}`;
        if (isAsleep(pet)) facts.push(`${who} is asleep`);
        else facts.push(`${who} is ${pet.sick ? 'sick' : 'wandering around'}`);
        if (isAsleep(pet) && pet.sick) facts.push('it is sick');
        if (pet.lightsOff) facts.push('the lights are off');
        if (pet.poops) facts.push(`${pet.poops} to clean up`);
        return facts.join(', ');
      }
      case 'growing':
        return `It is growing into a ${nameOf(pet)}`;
      case 'memorial':
        return `It lived to age ${age(pet)}. ${pet.mate ? 'Hatch its egg?' : 'Start a new egg?'}`;
      case 'clock':
        return `Clock: ${clockText(pet.clock)}`;
      case 'food':
        return `Food menu: ${FOODS[view.cursor]} selected`;
      case 'status':
        return [
          `Age ${age(pet)}, weight ${pet.weight}`,
          `Hunger: ${hearts('hunger')}`,
          `Happiness: ${hearts('happiness')}`,
          `Manners: ${pet.discipline} of ${MAX_DISCIPLINE}`,
          `Generation ${pet.generation}, ${pet.mate ? 'one egg waiting' : 'no egg'}`,
        ][view.page]!;
      case 'eating':
        return `Eating a ${view.food}`;
      case 'reaction':
        return {
          no: 'It refuses',
          happy: 'It is happy',
          sad: 'It is upset: it had done nothing wrong',
          scolded: 'It learned a lesson',
          medicine: 'Taking medicine',
          flush: 'Cleaning up',
        }[view.kind];
      case 'games':
        return `Games: ${view.cursor === 0 ? 'guess where it looks' : 'copy its moves'}`;
      case 'show': {
        const move = this.moveShown(view);
        return `Round ${view.round} of ${ROUNDS}, watch: ${move ? `${move.index + 1}, ${move.side}` : '...'}`;
      }
      case 'repeat':
        return `Your turn: move ${view.done + 1} of ${movesIn(view.round)}`;
      case 'visit':
        return `${capital(view.kind)} came to visit${view.egg ? '. They have an egg! It will hatch after your pet' : ''}`;
      case 'guess':
        return `Round ${view.round} of ${ROUNDS}: will it look left or right?`;
      case 'reveal':
        return `It looked ${view.side}: ${view.right ? 'right guess' : 'wrong guess'}`;
      case 'score':
        return `${isWin(view.wins) ? 'You win' : 'You lose'}, ${view.wins} to ${ROUNDS - view.wins}`;
    }
  }

  /** The move being shown at this moment, if any. */
  private moveShown(v: { moves: readonly Side[]; round: number; since: number }): { index: number; side: Side } | null {
    const t = this.now - v.since - LEAD_IN;
    const index = Math.floor(t / MOVE_TIME);
    if (t < 0 || index >= movesIn(v.round) || t % MOVE_TIME >= LOOK_TIME) return null;
    return { index, side: v.moves[index]! };
  }

  // Drawing

  draw(): Frame {
    const f = new Frame();
    const { pet, view, now } = this;
    const beat = Math.floor(now / BEAT);
    const { idle, eating } = lookOf(pet);
    switch (view.name) {
      case 'home':
        this.drawHome(f, beat);
        break;
      case 'memorial':
        f.text('AGE', 1, 2);
        right(f, String(age(pet)), 2);
        if (pet.mate) f.draw(EGG_SMALL, 13, 9);
        else centre(f, 'NEW?', 9);
        break;
      case 'clock':
        centre(f, clockText(pet.clock), 5);
        break;
      case 'food':
        f.draw(POINTER, 1, 2 + view.cursor * 7);
        f.text('MEAL', 7, 2);
        f.text('SNACK', 7, 9);
        break;
      case 'status':
        this.drawStatus(f, view.page);
        break;
      case 'eating': {
        const t = Math.max(0, now - view.since);
        const food = FOOD[view.food][Math.floor(t / BITE)];
        if (food) f.draw(food, 5, HEIGHT - 7);
        const biting = food !== undefined && t % BITE < BITE / 2;
        stand(f, biting ? eating : idle[0], 14);
        break;
      }
      case 'reaction': {
        const t = Math.max(0, now - view.since);
        const wiggle = Math.floor(t / 250) % 2 === 1;
        switch (view.kind) {
          case 'no':
            stand(f, idle[0], 11, wiggle);
            break;
          case 'happy':
            stand(f, idle[0], 11, false, wiggle ? hop(idle[0]) : 0);
            f.draw(HEART_FULL, 25, wiggle ? 1 : 3);
            f.draw(HEART_FULL, 2, wiggle ? 3 : 1);
            break;
          case 'sad':
            stand(f, idle[1], 11);
            f.draw(GLOOM, 24, wiggle ? 1 : 2);
            break;
          case 'scolded':
            if (wiggle) f.draw(SHOUT, 4, 4);
            stand(f, idle[1], 14, true);
            break;
          case 'medicine':
            f.draw(SYRINGE, wiggle ? 5 : 3, 7);
            stand(f, idle[wiggle ? 1 : 0], 16);
            break;
          case 'flush': {
            const shift = Math.floor((t / REACTION_TIME) * (WIDTH + 4));
            drawPoops(f, view.poops, -shift);
            f.draw(WAVE, WIDTH - shift, 0);
            break;
          }
        }
        break;
      }
      case 'growing': {
        // Flickers between the old shape and the new one, which wins.
        const t = Math.max(0, now - view.since) / GROWING_TIME;
        const grown = t > 0.75 || Math.floor(t * 16) % 2 === 1;
        const sprite = grown ? idle[0] : view.from;
        stand(f, sprite, Math.floor((WIDTH - spriteWidth(sprite)) / 2));
        if (t > 0.75) for (const x of [2, 25]) f.draw(STAR[Math.floor(now / 250) % 2 ? 1 : 0], x, 3);
        break;
      }
      case 'games':
        f.draw(POINTER, 1, 2 + view.cursor * 7);
        f.text('LOOK', 7, 2);
        f.text('COPY', 7, 9);
        break;
      case 'show': {
        drawLooking(f, idle[0], this.moveShown(view)?.side ?? null);
        // The last round went well.
        if (view.round > 1 && now - view.since < LEAD_IN * 0.7) f.draw(HEART_FULL, 25, 2);
        break;
      }
      case 'repeat':
        if (view.done > 0 && now - view.since < ECHO_TIME) drawLooking(f, idle[0], view.moves[view.done - 1]!);
        else {
          f.draw(POINTER, 1, 6, true);
          f.draw(POINTER, WIDTH - 4, 6);
          drawLooking(f, idle[beat % 2 ? 1 : 0], null);
        }
        break;
      case 'visit':
        this.drawVisit(f, view, idle);
        break;
      case 'guess':
        f.draw(POINTER, 1, 6, true);
        f.draw(POINTER, WIDTH - 4, 6);
        stand(f, idle[0], pet.stage === 'baby' ? 12 : 11, beat % 2 === 1);
        break;
      case 'reveal': {
        const goingRight = view.side === 'right';
        stand(f, idle[0], goingRight ? 18 : 4, goingRight);
        f.draw(view.right ? HEART_FULL : CROSS, goingRight ? 6 : 21, 5);
        break;
      }
      case 'score':
        centre(f, isWin(view.wins) ? 'WIN' : 'LOSE', 2);
        centre(f, `${view.wins}:${ROUNDS - view.wins}`, 9);
        break;
    }
    return f;
  }

  private drawStatus(f: Frame, page: number): void {
    const { pet } = this;
    if (page === 0) {
      f.text('AGE', 1, 2);
      right(f, String(age(pet)), 2);
      f.text('WT', 1, 9);
      right(f, String(pet.weight), 9);
    } else if (page === 4) {
      f.text('GEN', 1, 2);
      right(f, String(pet.generation), 2);
      f.text('EGG', 1, 9);
      if (pet.mate) f.draw(EGG_SMALL, WIDTH - 7, 9);
      else right(f, '0', 9);
    } else if (page === 3) {
      centre(f, 'MANNERS', 1);
      for (let y = 9; y < 14; y++) {
        for (let x = 2; x < 30; x++) {
          const edge = y === 9 || y === 13 || x === 2 || x === 29;
          if (edge || x < 2 + pet.discipline * 7) f.set(x, y);
        }
      }
    } else {
      const stat: Stat = page === 1 ? 'hunger' : 'happiness';
      centre(f, page === 1 ? 'HUNGRY' : 'HAPPY', 1);
      for (let i = 0; i < MAX_HEARTS; i++) f.draw(i < pet[stat] ? HEART_FULL : HEART_EMPTY, 3 + i * 7, 9);
    }
  }

  /** The visitor walks in from the left, they jump for joy, and it walks out again. */
  private drawVisit(f: Frame, view: { kind: Kind; egg: boolean; since: number }, host: Look['idle']): void {
    const t = Math.max(0, this.now - view.since) / VISIT_TIME;
    const step = Math.floor(this.now / 250) % 2 ? 1 : 0;
    const guest = LOOKS[view.kind].idle;
    const width = spriteWidth(guest[0]);
    const along = t < 0.25 ? t / 0.25 : t > 0.8 ? (1 - t) / 0.2 : 1;
    const x = Math.round(-width + along * (width + 1));
    const together = along === 1;
    stand(f, guest[together ? 0 : step], x, t <= 0.8, together && step ? hop(guest[0]) : 0);
    stand(f, host[together ? 0 : step], WIDTH - 1 - spriteWidth(host[0]), false, together && !step ? hop(host[0]) : 0);
    if (!together) return;
    // An egg appears between them, or a heart above.
    if (view.egg && t > 0.5) f.draw(EGG_SMALL, 13, HEIGHT - EGG_SMALL.length);
    f.draw(HEART_FULL, 14, step);
  }

  private drawHome(f: Frame, beat: number): void {
    const { pet } = this;
    if (pet.dead) {
      stand(f, GRAVE, 8);
      f.draw(STAR[beat % 2 ? 1 : 0], 25, 1);
      return;
    }
    if (pet.stage === 'egg') {
      const soon = RULES.egg.lasts! - pet.stageTime < HATCHING_SOON;
      // Rocks now and then, and constantly once it is about to hatch.
      const rocking = soon || beat % 8 < 2;
      stand(f, soon ? EGG_CRACKED : pet.parents ? EGG_FAMILY : EGG, 10 + (rocking ? beat % 2 : 0));
      return;
    }

    const asleep = isAsleep(pet);
    const zzz = ZZZ[Math.floor(beat / 2) % 2 ? 1 : 0];
    if (pet.lightsOff) {
      // In the dark: only the snoring, or two open eyes.
      if (asleep) f.draw(zzz, 12, 4);
      else f.draw(['##..##', '##..##'], 13, 8);
      f.invert();
      return;
    }

    const { idle, asleep: sleeping } = lookOf(pet);
    const width = spriteWidth(idle[0]);
    const badge = pet.sick ? SKULL : asleep ? zzz : null;
    if (!badge) {
      drawPoops(f, pet.poops);
      const { x, goingRight } = wander(beat, WIDTH - Math.ceil(pet.poops / 2) * 8 - width);
      stand(f, idle[beat % 2 ? 1 : 0], x, goingRight);
      return;
    }
    // Too ill or sleepy to walk. The badge takes turns with the poop in its place, if any.
    const showBadge = pet.poops < MAX_POOPS || beat % 4 < 2;
    drawPoops(f, showBadge ? Math.min(pet.poops, MAX_POOPS - 1) : pet.poops);
    stand(f, asleep ? sleeping : idle[Math.floor(beat / 2) % 2 ? 1 : 0], 0);
    if (showBadge) f.draw(badge, width + 1, 0);
  }
}

/** The pet in a few words, to tell two of them apart. */
export function summary(pet: Pet): string {
  if (pet.stage === 'egg') return 'an egg';
  return `${nameOf(pet)}, age ${age(pet)}${pet.dead ? ', no longer alive' : ''}`;
}

const lookOf = (pet: Pet): Look => LOOKS[pet.form ?? (pet.stage === 'baby' ? 'baby' : 'child')];

const capital = (word: string): string => word[0]!.toUpperCase() + word.slice(1);

const nameOf = (pet: Pet): string => (pet.form ? capital(pet.form) : pet.stage);

const movesIn = (round: number): number => FIRST_MOVES + round - 1;
const showTime = (round: number): number => LEAD_IN + movesIn(round) * MOVE_TIME;

/** How high a sprite can jump without leaving the screen. */
const hop = (sprite: Sprite): number => Math.min(3, HEIGHT - sprite.length);

const isWin = (wins: number) => wins * 2 > ROUNDS;

const ended = (now: number, since: number, lasts: number) => now - since >= lasts || now < since;

/** A walk that depends only on the time: strolls between two edges, with pauses. */
function wander(beat: number, range: number): { x: number; goingRight: boolean } {
  // 12 beats per phrase: walk for 8, rest for 4.
  const steps = Math.floor(beat / 12) * 8 + Math.min(beat % 12, 8);
  const phase = steps % (range * 2);
  return phase < range ? { x: phase, goingRight: true } : { x: range * 2 - phase, goingRight: false };
}

/** Steps to one side and looks there, or stands in the middle. */
function drawLooking(f: Frame, sprite: Sprite, side: Side | null): void {
  const width = spriteWidth(sprite);
  if (side === null) return stand(f, sprite, Math.floor((WIDTH - width) / 2));
  const right = side === 'right';
  stand(f, sprite, right ? WIDTH - 4 - width : 4, right);
  f.draw(POINTER, right ? WIDTH - 3 : 0, 6, !right);
}

/** Piles up from the bottom right, two to a column. */
function drawPoops(f: Frame, count: number, shift = 0): void {
  for (let i = 0; i < count; i++) {
    f.draw(POOP, WIDTH - 7 - Math.floor(i / 2) * 8 + shift, i % 2 ? 0 : HEIGHT - POOP.length);
  }
}

/** Without the blank columns some sprites carry on the right. */
const spriteWidth = (sprite: Sprite): number => Math.max(...sprite.map((r) => r.lastIndexOf('#') + 1));

/** Draws a sprite standing on the bottom edge, or `up` dots above it. */
function stand(f: Frame, sprite: Sprite, x: number, flip = false, up = 0): void {
  const width = spriteWidth(sprite); // so that flipping stays in place
  f.draw(sprite.map((r) => r.slice(0, width)), x, HEIGHT - sprite.length - up, flip);
}

function centre(f: Frame, text: string, y: number): void {
  f.text(text, Math.floor((WIDTH - textWidth(text)) / 2), y);
}

function right(f: Frame, text: string, y: number): void {
  f.text(text, WIDTH - 1 - textWidth(text), y);
}

function clockText(clock: number): string {
  const minutes = Math.floor((clock % DAY) / 60_000);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}
