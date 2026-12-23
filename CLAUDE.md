# Virtual pet

A web recreation of the 1990s keychain virtual pet: the feel of the 1996-97 originals, with our own characters.
The Tamagotchi name, characters and sprites belong to Bandai: never copy them into the game.

## Commands

- `npm run dev`: local server. Add `#fast` to the address for 60x time on a separate test pet (its time stops while the page is closed).
- `npm test`: unit tests
- `npm run build`: type-check, then build one self-contained `dist/index.html`

## Structure

- `src/core/`: the pet's rules and save format. Pure functions; no clock, DOM or storage.
- `src/device/`: buttons, menus, sprites and the 32x16 dot screen. No DOM; it is given the time.
- `src/web/`: the browser page. The only place that touches the DOM, `Date.now()` and `localStorage`.

Keep these layers separate: the first two are meant to be portable to a physical device.

## Conventions

- Plain TypeScript, no UI framework and no runtime dependencies.
- Time is in milliseconds. `advance(pet, a + b)` must equal advancing by `a` then `b`, so that time away from the app is fair. Tests check this.
- All timings live in `RULES` and `CARE` in `src/core/pet.ts`.
- Everything that happens over time is a timer in `running()` / `fire()`. Needs only build up while the pet is awake.
- A well-kept pet must survive a full day alone; tests check this.
- Sleep follows `pet.clock`, which the device keeps on local time.
- Changing the shape of `Pet` must not lose existing pets: bump the save version and convert old saves in `save.ts`.
- The page must also work in a sandboxed frame: no `alert`/`confirm`, and storage may throw.
- See `ROADMAP.md` for what is done and next. Update it when a step lands.
