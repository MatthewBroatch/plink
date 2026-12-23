/** A listening room: the real NEW ENEMY entrance with each of the scores. Not part of the game. */
import '@fontsource/bowlby-one';
import '@fontsource-variable/figtree';
import { TARGETS } from '../../content/targets';
import type { RangeApi, Settings, YardPlan } from '../../core/types';
import { Range } from '../../range/range';
import type { Star } from '../../range/show';
import type { MakeScore, Score } from '../band';
import { createBoss } from '../boss';
import { createSfx } from '../sfx';
import { rock } from './rock';
import { village } from './village';
import { western } from './western';

const SCORES: { name: string; line: string; make: MakeScore }[] = [
  { name: 'The Orchestra', line: 'In the game now. Brass, choir and a very old car horn.', make: createBoss },
  { name: 'The Showdown', line: 'High noon. Whip crack, twangy guitar, whistling, trumpets.', make: western },
  { name: 'Stadium Rock', line: 'Chugging guitars, double kick drums and a roaring crowd.', make: rock },
  { name: 'The Village Band', line: 'Kazoos, a tuba, a frying pan and two bicycle horns.', make: village },
];
let pick = 0, star: Star = 'can', left: number[] = [], timer = 0, run = 0;
const settings: Settings = { master: 0.7, aimMode: 'cursor', sensitivity: 0.05, fov: 90, crosshair: { style: 'cross', color: '#ffffff', size: 9, gap: 4 }, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, quality: 'high', notation: 'suffix', showFps: false };
const plan: YardPlan = { cans: 4, plates: 2, balloonEvery: 0, coinTier: 0, coinEvery: 6.5, coinSeconds: 5, coinShot: 0.35 };

/** Passes each cue to the chosen score, on a fresh stage every time, so the last one never rings on into the next. */
const chooser: MakeScore = (ctx, out, noise) => {
  let on: Score = SCORES[pick]!.make(ctx, out, noise);
  const pass = (n: keyof Score) => (o: { pitch?: number; volume?: number }) => { if (n === 'bossIn') { on.bossOut({}); on = SCORES[pick]!.make(ctx, out, noise); } on[n](o); };
  return { bossIn: pass('bossIn'), bossHit: pass('bossHit'), bossHorn: pass('bossHorn'), bossWhip: pass('bossWhip'), bossReveal: pass('bossReveal'), bossRise: pass('bossRise'), bossTitle: pass('bossTitle'), bossOut: pass('bossOut') };
};
const sfx = createSfx(() => settings.master, chooser), nothing = (): void => {};
const pay = { tin: 1, crit: false, text: '+1' };
const api: RangeApi = {
  settings: () => settings, zone: () => 'backyard', helpers: () => ({}), flow: () => 0, sfx, hit: () => pay, miss: nothing, track: () => null, golden: () => ({ title: '', text: '' }), balloon: () => ({ title: '', text: '' }),
  yard: () => plan, gunLook: () => 1, teachBalloon: () => false, drillFinished: nothing, drillAborted: nothing, pointerLockChanged: nothing,
};
const $ = (id: string): HTMLElement => document.getElementById(id)!, range = new Range($('stage'), api);

function draw(): void {
  [...$('scores').children].forEach((e, i) => e.setAttribute('aria-pressed', String(i === pick)));
  [...$('enemies').children].forEach((e, i) => e.setAttribute('aria-pressed', String(TARGETS[i]!.id === star)));
  $('all').textContent = left.length ? 'Stop' : 'Play all four in a row';
}
function play(i: number): void {
  sfx.resume(); clearTimeout(timer); pick = i; draw(); const me = ++run;
  const t = TARGETS.find((x) => x.id === star)!, go = (): void => range.introduce(star, t.title, t.line, () => { if (me === run && left.length) timer = window.setTimeout(() => play(left.shift()!), 700); draw(); });
  // The very first press has to wait for the sound to wake up.
  timer = window.setTimeout(go, first ? 250 : 30); first = false;
}
let first = true;
SCORES.forEach((s, i) => { const b = document.createElement('button'), n = document.createElement('b'), l = document.createElement('span'); n.textContent = s.name; l.textContent = s.line; b.append(n, l); b.onclick = () => { left = []; play(i); }; $('scores').append(b); });
TARGETS.forEach((t) => { const b = document.createElement('button'); b.textContent = t.name; b.onclick = () => { left = []; star = t.id as Star; play(pick); }; $('enemies').append(b); });
$('all').onclick = () => { if (left.length) { left = []; clearTimeout(timer); draw(); return; } left = [1, 2, 3]; play(0); };
$('vol').oninput = (e) => { settings.master = Number((e.target as HTMLInputElement).value) / 100; };
draw();
Object.assign(window, { lab: { SCORES, play, range } });
