/** A listening room: the real NEW ENEMY entrance for every enemy. Not part of the game. */
import '@fontsource/bowlby-one';
import '@fontsource-variable/figtree';
import { LOCALS } from '../../content/locals';
import { TARGETS } from '../../content/targets';
import type { RangeApi, Settings, YardPlan } from '../../core/types';
import { Range } from '../../range/range';
import type { Star } from '../../range/show';
import { createSfx } from '../sfx';

const STARS = [...TARGETS, ...LOCALS];
let star: Star = 'can', left: Star[] = [], timer = 0, run = 0;
const settings: Settings = { master: 0.7, aimMode: 'cursor', sensitivity: 0.05, fov: 90, crosshair: { style: 'cross', color: '#ffffff', size: 9, gap: 4 }, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, quality: 'high', notation: 'suffix', showFps: false, counts: false };
const plan: YardPlan = { cans: 4, plates: 2, balloonEvery: 0, coinTier: 0, coinEvery: 6.5, coinSeconds: 5, coinShot: 0.35, local: null, localEvery: 55 };

const sfx = createSfx(() => settings.master), nothing = (): void => {};
const pay = { tin: 1, crit: false, text: '+1' };
const api: RangeApi = {
  settings: () => settings, zone: () => 'backyard', helpers: () => ({}), flow: () => 0, sfx, hit: () => pay, miss: nothing, track: () => null, golden: () => ({ title: '', text: '' }), balloon: () => ({ title: '', text: '' }), beaten: () => ({ title: '', text: '' }),
  yard: () => plan, gunLook: () => 1, teachBalloon: () => false, bossOver: () => ({ title: '', text: '' }), drillFinished: nothing, drillAborted: nothing, pointerLockChanged: nothing,
};
const $ = (id: string): HTMLElement => document.getElementById(id)!, range = new Range($('stage'), api);

function draw(): void {
  [...$('enemies').children].forEach((e, i) => e.setAttribute('aria-pressed', String(STARS[i]!.id === star)));
  $('all').textContent = left.length ? 'Stop' : 'Play them all in a row';
}
function play(next: Star): void {
  sfx.resume(); clearTimeout(timer); star = next; draw(); const me = ++run;
  const t = STARS.find((x) => x.id === star)!, go = (): void => range.introduce(star, t.title, t.line, () => { if (me === run && left.length) timer = window.setTimeout(() => play(left.shift()!), 700); draw(); });
  // The very first press has to wait for the sound to wake up.
  timer = window.setTimeout(go, first ? 250 : 30); first = false;
}
let first = true;
STARS.forEach((t) => { const b = document.createElement('button'); b.textContent = t.name; b.onclick = () => { left = []; play(t.id as Star); }; $('enemies').append(b); });
$('all').onclick = () => { if (left.length) { left = []; clearTimeout(timer); draw(); return; } left = STARS.slice(1).map((t) => t.id as Star); play('can'); };
$('vol').oninput = (e) => { settings.master = Number((e.target as HTMLInputElement).value) / 100; };
draw();
Object.assign(window, { lab: { play, range, sfx } });
