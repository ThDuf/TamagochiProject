# Virtual pet

A web recreation of the 1990s keychain virtual pet: the feel of the 1996-97 originals, with our own characters.
The Tamagotchi name, characters and sprites belong to Bandai: never copy them into the game.

## Commands

- `npm run dev`: local server. Add `#fast` to the address for 60x time on a separate test pet (its time stops while the page is closed).
- `npm test`: unit tests
- `npm run build`: type-check, then build `dist/`. Its `index.html` is self-contained; the other files only make a self-hosted copy installable and usable offline

Every push to the default branch is tested and deployed to GitHub Pages (`.github/workflows/pages.yml`). The page inside Claude is updated separately, by publishing `dist/index.html`.

## Structure

- `src/core/`: the pet's rules and save format. Pure functions; no clock, DOM or storage.
- `src/device/`: buttons, menus, sprites and the 32x16 dot screen. No DOM; it is given the time.
- `src/web/`: the browser page. The only place that touches the DOM, `Date.now()`, `localStorage` and the shared database.

Keep these layers separate: the first two are meant to be portable to a physical device.

## Conventions

- Plain TypeScript, no UI framework and no runtime dependencies.
- Time is in milliseconds. `advance(pet, a + b)` must equal advancing by `a` then `b`, so that time away from the app is fair. Tests check this.
- All timings live in `RULES` and `CARE` in `src/core/pet.ts`.
- Everything that happens over time is a timer in `running()` / `fire()`. Needs only build up while the pet is awake.
- A well-kept pet must survive a full day alone; tests check this.
- Mistakes are counted per hour of an ignored call, so that more care always scores better. The limits in `nextTeen` / `nextAdult` were tuned by simulation: about 5 visits a day gives the best adult, 4 the second, 2 the worst.
- Characters are defined in `LOOKS` in `sprites.ts`, at most 12 dots wide and 15 high.
- Sleep follows `pet.clock`, which the device keeps on local time.
- Changing the shape of `Pet` must not lose existing pets: bump the save version and convert old saves in `save.ts`.
- The page must also work in a sandboxed frame: no `alert`/`confirm`, and storage may throw.
- Inside Claude, the pet is shared between its owner's devices through the page's database, at `data/users/<id>/pet` (needs the `db` and `user` capabilities). `src/core/sync.ts` decides who wins and explains why. Write only when someone cares for the pet, never because time passed, and never before the server has answered.
- Anything that changes the pet from a press must go through `cared()` in `main.ts`, or it will not be shared.
- Visits (`src/core/visit.ts`) use a code swapped by the owners, with no server. Codes refer to characters by position in `KINDS`: only add at the end, or codes from other versions break.
- An egg from a visit waits in `mate` and hatches after its parent, so a visit never costs a pet.
- No sound: the owner does not want beeps.
- See `ROADMAP.md` for what is done and next. Update it when a step lands.
