// The 32x16 dot screen.
export const WIDTH = 32;
export const HEIGHT = 16;

/** '#' is a lit dot; anything else is transparent. */
export type Sprite = readonly string[];

export class Frame {
  readonly dots = new Uint8Array(WIDTH * HEIGHT);

  set(x: number, y: number): void {
    if (x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT) this.dots[y * WIDTH + x] = 1;
  }

  get(x: number, y: number): boolean {
    return this.dots[y * WIDTH + x] === 1;
  }

  draw(sprite: Sprite, x: number, y: number, flip = false): void {
    sprite.forEach((row, dy) => {
      for (let i = 0; i < row.length; i++) {
        if (row[i] === '#') this.set(x + (flip ? row.length - 1 - i : i), y + dy);
      }
    });
  }

  invert(): void {
    this.dots.forEach((dot, i) => (this.dots[i] = 1 - dot));
  }

  text(text: string, x: number, y: number): void {
    for (const char of text) {
      const glyph = FONT[char];
      if (glyph) this.draw(glyph, x, y);
      x += (glyph?.[0]?.length ?? 2) + 1;
    }
  }

  toString(): string {
    return Array.from({ length: HEIGHT }, (_, y) =>
      Array.from({ length: WIDTH }, (_, x) => (this.get(x, y) ? '#' : '.')).join(''),
    ).join('\n');
  }
}

export const textWidth = (text: string): number =>
  [...text].reduce((w, c) => w + (FONT[c]?.[0]?.length ?? 2) + 1, -1);

const FONT: Record<string, Sprite> = {
  '0': ['###', '#.#', '#.#', '#.#', '###'],
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['###', '..#', '###', '#..', '###'],
  '3': ['###', '..#', '.##', '..#', '###'],
  '4': ['#.#', '#.#', '###', '..#', '..#'],
  '5': ['###', '#..', '###', '..#', '###'],
  '6': ['###', '#..', '###', '#.#', '###'],
  '7': ['###', '..#', '..#', '.#.', '.#.'],
  '8': ['###', '#.#', '###', '#.#', '###'],
  '9': ['###', '#.#', '###', '..#', '###'],
  '?': ['###', '..#', '.#.', '...', '.#.'],
  ':': ['.', '#', '.', '#', '.'],
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  C: ['.##', '#..', '#..', '#..', '.##'],
  E: ['###', '#..', '##.', '#..', '###'],
  G: ['.##', '#..', '#.#', '#.#', '.##'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
  O: ['###', '#.#', '#.#', '#.#', '###'],
  P: ['##.', '#.#', '##.', '#..', '#..'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  W: ['#...#', '#...#', '#.#.#', '##.##', '#...#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
};
