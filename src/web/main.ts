import './style.css';
import { decode, encode } from '../core/save';
import { newEgg } from '../core/pet';
import { Device, ICON_ORDER, timeOfDay, type Button } from '../device/device';
import { HEIGHT, WIDTH } from '../device/frame';
import { ICONS } from '../device/sprites';

// Adding #fast to the address runs time 60x faster, on a separate test pet
// whose time stops while the page is closed.
const fast = location.hash === '#fast';
const SAVE_KEY = fast ? 'pocket-pet-fast' : 'pocket-pet';
const SAVE_EVERY = 10_000;
const INK = '#23291c';
const GHOST = 'rgba(35, 41, 28, 0.06)';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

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
    localStorage.setItem(SAVE_KEY, encode(device.pet, now));
  } catch {
    $('#notice').textContent = 'This browser is blocking storage, so your pet will be lost when you close the page.';
  }
}

const start = read();
const device = new Device(
  start?.pet ?? newEgg(timeOfDay(Date.now())),
  start && !fast ? start.at : Date.now(),
  fast ? 60 : 1,
);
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

function press(button: Button): void {
  device.press(button, Date.now());
  save();
  render();
}

for (const el of document.querySelectorAll<HTMLButtonElement>('[data-button]')) {
  el.addEventListener('click', () => press(el.dataset.button as Button));
}

const dialog = $<HTMLDialogElement>('#confirm');

addEventListener('keydown', (e) => {
  const key = e.key.toUpperCase();
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || dialog.open) return;
  if (key !== 'A' && key !== 'B' && key !== 'C') return;
  const el = $(`[data-button="${key}"]`);
  el.classList.add('down');
  setTimeout(() => el.classList.remove('down'), 120);
  press(key);
});

function startOver(): void {
  device.reset(Date.now());
  save();
  render();
}

$('#new-egg').addEventListener('click', () => {
  if (device.pet.dead) return startOver();
  dialog.returnValue = '';
  dialog.showModal();
});
dialog.addEventListener('close', () => {
  if (dialog.returnValue === 'reset') startOver();
});

// Another tab took care of the pet: follow it.
addEventListener('storage', (e) => {
  if (e.key !== SAVE_KEY) return;
  const other = decode(e.newValue, Date.now(), timeOfDay);
  if (other) device.sync(other.pet, other.at);
  render();
});
addEventListener('pagehide', save);
addEventListener('hashchange', () => location.reload());

save();
render();
setInterval(tick, 100);
