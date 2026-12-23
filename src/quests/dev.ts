// Dev harness, not part of the game build. Open /src/quests/dev.html on `npx vite --port 5202 --strictPort`.
import '@fontsource/bowlby-one';
import '@fontsource-variable/figtree';
import type { QuestCtx, QuestHandle, QuestId, QuestResult, Settings } from '../core/types';
import { COLLECTIBLES } from '../content/collectibles';
import { QUESTS } from './index';
import { type Skill, makeBot, sweep } from './bots';
import { questDebug } from './lib/stage';
import { mulberry, rnd } from './lib/util';

const settings: Settings = {
  master: 0.5, aimMode: 'cursor', sensitivity: 0.05, fov: 90, crosshair: { style: 'cross', color: '#fbfaf3', size: 6, gap: 5 },
  reducedMotion: false, quality: 'high', notation: 'suffix', showFps: false, counts: false,
};
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const stage = $('#stage'), bar = $('#bar'), out = $('#out');
let handle: QuestHandle | null = null, result: QuestResult | null = null, mastery = 1, practice = false, bot: ReturnType<typeof makeBot> | null = null, botRaf = 0;
const sounds: Record<string, number> = {};
const loops: Record<string, number> = {};

function start(id: QuestId, seed?: number) {
  stop();
  rnd.f = seed === undefined ? Math.random : mulberry(seed);
  result = null; out.textContent = `${id}, mastery ${mastery}`;
  const ctx: QuestCtx = {
    settings: () => settings, mastery, practice,
    sfx: { play: (n) => { sounds[n] = (sounds[n] ?? 0) + 1; }, loop: (n, l) => { loops[n] = l; } },
    finish: (r) => {
      result = r; out.textContent = JSON.stringify(r);
      const bad = r.found.filter((f) => !COLLECTIBLES.some((c) => c.id === f && c.quest === id && c.minLevel <= mastery));
      if (bad.length) console.error('Bad drops', bad);
    },
  };
  handle = QUESTS[id].mount(stage, ctx);
}
function stop() { cancelAnimationFrame(botRaf); handle?.dispose(); handle = null; bot = null; }

/** Plays a whole game at once, through real pointer events, and returns the result. */
function run(id: QuestId, skill: Skill, m = 1, seed = 1, touch = false) {
  mastery = m; questDebug.manual = true; start(id, seed);
  const cur = questDebug.current!; bot = makeBot(id, skill, cur, touch, seed);
  cur.step(200, (dt) => bot!.tick(dt));
  const r = result as QuestResult | null; stop(); questDebug.manual = false;
  return r;
}
/** Average over seeds. */
function calib(id: QuestId, skill: Skill, m = 1, n = 5, touch = false) {
  const rs = Array.from({ length: n }, (_, i) => run(id, skill, m, i + 1, touch)!);
  const s = rs.map((r) => r.score);
  return { mean: Math.round(s.reduce((a, b) => a + b, 0) / n), scores: s.join(' '), eg: rs[0]!.headline, stats: rs[0]!.stats.map((x) => `${x.label} ${x.value}`).join(', '), found: rs[0]!.found.length };
}
/** Plays up to `sec` with a bot and leaves the frame on screen, for screenshots. */
function pose(id: QuestId, skill: Skill, sec: number, m = 1, seed = 1, touch = false) {
  mastery = m; questDebug.manual = true; document.body.classList.add('bare'); start(id, seed);
  const cur = questDebug.current!; bot = makeBot(id, skill, cur, touch, seed);
  cur.step(sec, (dt) => bot!.tick(dt)); cur.frame();
  return cur.phase();
}
function more(sec: number) { const c = questDebug.current!; c.step(sec, (dt) => bot!.tick(dt)); c.frame(); return c.phase(); }
function live() { questDebug.manual = false; questDebug.speed = 1; document.body.classList.remove('bare'); }

const button = (t: string, f: () => void) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; bar.append(b); return b; };
for (const id of Object.keys(QUESTS) as QuestId[]) button(id, () => { live(); start(id); });
const sel = document.createElement('select');
for (let i = 1; i <= 20; i++) sel.add(new Option(`Mastery ${i}`, String(i)));
sel.onchange = () => { mastery = Number(sel.value); }; bar.append(sel);
const toggle = (t: string, f: (on: boolean) => void) => { const l = document.createElement('label'), c = document.createElement('input'); c.type = 'checkbox'; c.onchange = () => f(c.checked); l.append(c, t); bar.append(l); };
toggle('Practice', (v) => { practice = v; });
toggle('Reduced motion', (v) => { settings.reducedMotion = v; });
toggle('Low quality', (v) => { settings.quality = v ? 'low' : 'high'; });
toggle('4x speed', (v) => { questDebug.speed = v ? 4 : 1; });
toggle('Pause', (v) => handle?.setPaused(v));
button('Dispose', stop);

declare global { interface Window { Q: unknown } }
window.Q = { start, stop, run, calib, pose, more, live, questDebug, sweep, settings, sounds, loops, set: (o: { mastery?: number; practice?: boolean }) => { mastery = o.mastery ?? mastery; practice = o.practice ?? practice; }, get handle() { return handle; }, get result() { return result; } };
