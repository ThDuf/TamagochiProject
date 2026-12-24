import './style.css';
import { decode, encode, type Link } from '../core/save';
import { advance, newEgg } from '../core/pet';
import { readCode, visitCode, type Refusal } from '../core/visit';
import { Device, ICON_ORDER, newId, summary, timeOfDay, type Button } from '../device/device';
import { HEIGHT, WIDTH } from '../device/frame';
import { ICONS } from '../device/sprites';
import { insideClaude, shareWithDevices } from './cloud';
import { makeInstallable } from './install';

// Adding #fast to the address runs time 60x faster, on a separate test pet
// whose time stops while the page is closed.
const fast = location.hash === '#fast';
const SAVE_KEY = fast ? 'pocket-pet-fast' : 'pocket-pet';
const SAVE_EVERY = 10_000;
const INK = '#23291c';
const GHOST = 'rgba(35, 41, 28, 0.06)';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const newRev = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

function read() {
  try {
    return decode(localStorage.getItem(SAVE_KEY), Date.now(), timeOfDay);
  } catch {
    return null;
  }
}

let lastSave = 0;
function save(): void {
  const now = Date.now();
  lastSave = now;
  device.update(now);
  try {
    localStorage.setItem(SAVE_KEY, encode(device.pet, now, link));
  } catch {
    $('#notice').textContent = 'This browser is blocking storage, so your pet will be lost when you close the page.';
  }
}

const start = read();
const device = new Device(
  start?.pet ?? newEgg(timeOfDay(Date.now()), newId()),
  start && !fast ? start.at : Date.now(),
  fast ? 60 : 1,
);
let link: Link = start?.link ?? { rev: newRev(), seen: [], fresh: true };
if (fast) $('#notice').textContent = 'Test mode: time runs 60 times faster.';

// Drawing

const DOT = 10;
const screen = $<HTMLCanvasElement>('#screen');
screen.width = WIDTH * DOT;
screen.height = HEIGHT * DOT;
const ctx = screen.getContext('2d')!;

for (const canvas of document.querySelectorAll<HTMLCanvasElement>('[data-icon]')) {
  const sprite = ICONS[canvas.dataset.icon as keyof typeof ICONS];
  canvas.width = canvas.height = 9 * 6;
  const c = canvas.getContext('2d')!;
  c.fillStyle = INK;
  sprite.forEach((row, y) => [...row].forEach((d, x) => d === '#' && c.fillRect(x * 6, y * 6, 6, 6)));
}

let shown = '';
function render(): void {
  const frame = device.draw();
  const hints = device.hints();
  const label = device.describe() + (device.attention ? '. It needs you!' : '');
  const key = frame.dots.join('') + device.selected + JSON.stringify(hints) + label;
  if (key === shown) return;
  shown = key;

  ctx.clearRect(0, 0, screen.width, screen.height);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      ctx.fillStyle = frame.get(x, y) ? INK : GHOST;
      ctx.fillRect(x * DOT, y * DOT, DOT - 1, DOT - 1);
    }
  }
  for (const icon of ICON_ORDER) $(`[data-icon="${icon}"]`).classList.toggle('on', device.selected === icon);
  $('[data-icon="attention"]').classList.toggle('on', device.attention);
  for (const [button, hint] of Object.entries(hints)) {
    $(`[data-hint="${button}"]`).textContent = hint;
    $(`[data-button="${button}"]`).setAttribute('aria-label', hint ? `${button}: ${hint}` : button);
  }
  screen.setAttribute('aria-label', label);
}

function tick(): void {
  const now = Date.now();
  device.update(now);
  if (Math.abs(now - lastSave) >= SAVE_EVERY) save();
  render();
}

// Input

/** To call when someone, not just time, changed the pet. */
function cared(): void {
  link = { ...link, rev: newRev(), fresh: false };
  save();
  cloud?.changed();
}

function press(button: Button): void {
  const now = Date.now();
  device.update(now);
  const before = JSON.stringify(device.pet);
  device.press(button, now);
  if (JSON.stringify(device.pet) !== before) cared();
  render();
}

for (const el of document.querySelectorAll<HTMLButtonElement>('[data-button]')) {
  el.addEventListener('click', () => press(el.dataset.button as Button));
}

const dialog = $<HTMLDialogElement>('#confirm');

addEventListener('keydown', (e) => {
  const key = e.key.toUpperCase();
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (key !== 'A' && key !== 'B' && key !== 'C') return;
  const el = $(`[data-button="${key}"]`);
  el.classList.add('down');
  setTimeout(() => el.classList.remove('down'), 120);
  press(key);
});

function startOver(): void {
  device.reset(Date.now());
  cared();
  render();
}

$('#new-egg').addEventListener('click', () => {
  if (device.pet.dead) return startOver();
  $('#confirm-text').textContent = device.pet.mate
    ? 'Your pet will move out, and its own egg will hatch next.'
    : 'Your current pet will be gone for good.';
  dialog.returnValue = '';
  dialog.showModal();
});
dialog.addEventListener('close', () => {
  if (dialog.returnValue === 'reset') startOver();
});

// Visits

const visits = $<HTMLDialogElement>('#visits');
const invite = $<HTMLInputElement>('#invite');
const guest = $<HTMLInputElement>('#guest');
const visitNote = $('#visit-note');

const REFUSALS: Record<Refusal | 'invalid' | 'expired', string> = {
  invalid: 'That code is not right. Copy the whole code and try again.',
  expired: 'That code is more than two days old. Ask your friend for a new one.',
  self: 'That is your own pet. Send this code to a friend, and paste theirs.',
  busy: 'Your pet cannot have visitors now: it must be hatched, awake and healthy.',
  again: 'This friend already visited today. Try again tomorrow.',
};

function openVisits(code = ''): void {
  const mine = visitCode(device.pet, Date.now());
  // Inside Claude the page's address is of no use to a friend, so only the code is given.
  invite.value = mine ? (insideClaude || !location.protocol.startsWith('http') ? mine : `${location.href.split('#')[0]}#${mine}`) : '';
  $('#can-invite').hidden = !mine;
  $('#cannot-invite').hidden = !!mine;
  guest.value = code;
  visitNote.textContent = '';
  if (!visits.open) visits.showModal();
}

$('#visit').addEventListener('click', () => openVisits());
$('#close-visits').addEventListener('click', () => visits.close());
$('#copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(invite.value);
    visitNote.textContent = 'Copied. Send it to your friend.';
  } catch {
    invite.focus();
    invite.select();
    visitNote.textContent = 'Copy the selected text and send it to your friend.';
  }
});
$('#let-in').addEventListener('submit', (e) => {
  e.preventDefault();
  const now = Date.now();
  const visitor = readCode(guest.value, now);
  const problem = typeof visitor === 'string' ? visitor : device.welcome(visitor, now);
  if (problem) {
    visitNote.textContent = REFUSALS[problem];
    return;
  }
  cared();
  visits.close();
  render();
});

// Another tab took care of the pet: follow it.
addEventListener('storage', (e) => {
  if (e.key !== SAVE_KEY) return;
  const other = decode(e.newValue, Date.now(), timeOfDay);
  if (!other) return;
  device.sync(other.pet, other.at);
  link = other.link;
  render();
});
addEventListener('pagehide', save);
addEventListener('hashchange', () => location.reload());

// Sharing between devices

const choice = $<HTMLDialogElement>('#choose');

const cloud = fast || !insideClaude ? null : shareWithDevices({
  get: () => ({ text: encode(device.pet, Date.now(), link), link }),
  setSeen(seen) {
    link = { ...link, seen };
    save();
  },
  adopt(other) {
    device.sync(other.pet, other.at);
    link = { rev: other.link.rev, seen: [other.link.rev], fresh: false };
    save();
    render();
  },
  read: (text) => decode(text, Date.now(), timeOfDay),
  choose: (other) =>
    new Promise((resolve) => {
      $('#mine').textContent = summary(device.pet);
      $('#theirs').textContent = summary(advance(other.pet, Date.now() - other.at));
      choice.returnValue = '';
      choice.addEventListener('close', () => {
        const v = choice.returnValue;
        resolve(v === 'mine' || v === 'theirs' ? v : null);
      }, { once: true });
      dialog.close();
      choice.showModal();
    }),
  status: (text) => ($('#sync').textContent = text),
});

save();
render();
setInterval(tick, 100);
if (!insideClaude) makeInstallable();

// Opened from a friend's link.
if (location.hash.startsWith('#visit-')) {
  openVisits(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search);
}
