/** Harness: the range with a mock core, plus a bot that plays with scripted pointer events. Not part of the build. */
import '@fontsource/bowlby-one';
import '@fontsource-variable/figtree';
import { DoubleSide, MeshBasicMaterial } from 'three';
import { DRILLS } from '../content/drills';
import type { DrillResult, RangeApi, Settings, ZoneId } from '../core/types';
import { AIMERS, landed, moveTime, type Aimer } from './aimModel';
import { Range } from './range';

const settings: Settings = { master: 0.7, aimMode: 'cursor', sensitivity: 0.05, fov: 90, crosshair: { style: 'cross', color: '#ffffff', size: 9, gap: 4 }, reducedMotion: false, quality: 'high', notation: 'suffix' };
const IDS = ['kid', 'gnome', 'sprinkler', 'tennis', 'scarecrow', 'grandma', 'crow', 'vane', 'tractor', 'satellite'];
const helpers: Record<string, number> = {};
let zone: ZoneId = 'backyard', flow = 0.4, tacc = 0;
const count = { hit: 0, miss: 0, track: 0, golden: 0, abort: 0, lock: '' };
const results: DrillResult[] = [];
const host = document.getElementById('host')!, bar = document.getElementById('bar')!, log = document.createElement('div'); log.id = 'log';
let ac: AudioContext | null = null;
const beep = (f: number, v: number): void => { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(v * 0.1, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.12); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.13); };
const pay = (k: number): { tin: number; crit: boolean; text: string } => { const crit = Math.random() < 0.06; return { tin: k, crit, text: crit ? `+${(k * 5).toFixed(1)}!` : `+${k.toFixed(1)}` }; };
const api: RangeApi = {
  settings: () => settings, zone: () => zone, helpers: () => helpers, flow: () => flow,
  sfx: { play: (n, o) => beep((n === 'plink' ? 700 : n === 'bull' ? 1200 : n === 'miss' ? 140 : 300) * (o?.pitch ?? 1), o?.volume ?? 1), loop: () => {} },
  hit: (r) => { count.hit++; flow = Math.min(1, flow + 0.02); return pay(1 + r.quality); }, miss: () => { count.miss++; },
  track: (dt, on) => { if (!on) return null; count.track += dt; tacc += dt; if (tacc < 0.2) return null; tacc -= 0.2; return pay(0.4); },
  golden: () => { count.golden++; return { title: 'Tin Rush', text: '5x tin for 30 seconds' }; },
  drillFinished: (r) => { results.push(r); say(JSON.stringify(r)); }, drillAborted: () => { count.abort++; say('aborted'); }, pointerLockChanged: (l) => { count.lock += l ? '1' : '0'; },
};
const say = (s: string): void => { log.textContent = s; };
const range = new Range(host, api);

const group = (name: string, items: [string, () => void][]): void => { const b = document.createElement('b'); b.textContent = name; bar.append(b); for (const [t, f] of items) { const e = document.createElement('button'); e.textContent = t; e.onclick = () => { ac ??= new AudioContext(); f(); }; bar.append(e); } };
const setHelpers = (n: number): void => { for (const i of IDS) helpers[i] = n; range.refreshHelpers(); };
const setZone = (z: ZoneId): void => { zone = z; range.setZone(z); };
const set = (p: Partial<Settings>): void => { Object.assign(settings, p); range.applySettings(); };
group('Drill', DRILLS.map((d) => [d.name, () => range.startDrill(d)]));
group('Zone', (['backyard', 'fair', 'quarry', 'boardwalk', 'moon'] as const).map((z) => [z, () => setZone(z)]));
group('Helpers', [0, 1, 3, 12, 50].map((n) => [String(n), () => setHelpers(n)]));
group('Set', [['cursor', () => set({ aimMode: 'cursor' })], ['fps', () => set({ aimMode: 'fps' })], ['high', () => set({ quality: 'high' })], ['low', () => set({ quality: 'low' })], ['calm', () => set({ reducedMotion: !settings.reducedMotion })], ['golden', () => range.spawnGolden(8)], ['pause', () => range.setPaused(true)], ['resume', () => range.setPaused(false)]]);
bar.append(log);
setInterval(() => { flow = Math.max(0, flow - 0.01); }, 200);

// ---------- Bot ----------
const cv = host.querySelector('canvas')!;
const send = (type: string, x: number, y: number, more: PointerEventInit = {}): void => { const r = cv.getBoundingClientRect(), R = range as unknown as { w: number; h: number }; // x, y as drawn; the canvas may be stretched until a resize lands
  cv.dispatchEvent(new PointerEvent(type, { clientX: r.left + (x * r.width) / R.w, clientY: r.top + (y * r.height) / R.h, button: type === 'pointermove' ? -1 : 0, buttons: 1, pointerId: 1, pointerType: 'mouse', bubbles: true, cancelable: true, ...more })); };
let lastTick = 0, bx = 300, by = 300, busy = 0, holding = false, bot = 0, aimer: Aimer = AIMERS[1]!, target: ReturnType<Range['probe']>[number] | null = null, seenRow = -1, holdFrom = 0;
/** Plays like `aimer`: same timing model as aimModel.ts, but through the real input path. */
const play = (): void => {
  if (!bot) return;
  if (!ticker) bot = requestAnimationFrame(play);
  const now = performance.now(), d = range.inDrill, tick = lastTick; lastTick = now;
  if (d && d !== 'run') { target = null; if (holding) { holding = false; send('pointerup', bx, by); } return; }
  const all = range.probe().filter((p) => p.born && p.down === 0 && p.x > 20 && p.x < host.clientWidth - 20), balloon = all.find((p) => p.kind === 'balloon');
  if (holding) {
    if (!balloon || now - holdFrom > (all.length === 1 ? 1e9 : 3000)) { holding = false; send('pointerup', bx, by); target = null; return; }
    const k = 1 - Math.exp(-(now - tick) / 1000 / (aimer.lag * 0.6)), n = aimer.noise * balloon.r * 1.1;
    bx += (balloon.x - bx) * k + (Math.random() - 0.5) * n; by += (balloon.y - by) * k + (Math.random() - 0.5) * n; send('pointermove', bx, by); return;
  }
  if (!target) {
    const near = all.filter((p) => p.kind !== 'golden').sort((a, b) => Math.hypot(a.x - bx, a.y - by) - Math.hypot(b.x - bx, b.y - by)), rows = near.filter((p) => p.kind === 'duck' && p.slot !== seenRow);
    target = (range.inDrill && rows.length && near.every((p) => p.kind === 'duck') ? rows[0] : near[0]) ?? null;
    if (!target) return;
    const fresh = now - target.born < 60;
    busy = now + 1000 * ((fresh ? aimer.react : 0) + moveTime(aimer, Math.hypot(target.x - bx, target.y - by), target.r * 2) + aimer.dwell);
    return;
  }
  if (now < busy) return;
  const t = range.probe().find((p) => p.t === target!.t && p.down === 0);
  target = null;
  if (!t) return;
  const a = Math.random() * 6.3, ok = landed(aimer, t.kind === 'cap' ? 0.22 : t.kind === 'can' ? 0.52 : 0.6), off = ok ? Math.random() * 0.6 * t.r : t.r * (t.kind === 'can' ? 2.9 : 1.6);
  bx = t.x + Math.cos(a) * off; by = t.y + Math.sin(a) * off; seenRow = t.slot; send('pointermove', bx, by); send('pointerdown', bx, by);
  if (t.kind === 'balloon') { holding = true; holdFrom = now; } else send('pointerup', bx, by);
};
/** Time full frames including the GPU: a 1-pixel read back waits for it. */
const bench = (n = 120): { avg: number; p95: number } => {
  const gl = cv.getContext('webgl2')!, px = new Uint8Array(4), t: number[] = [];
  for (let i = 0; i < n; i++) { const a = performance.now(); range.step(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); }
  t.sort((a, b) => a - b); return { avg: +(t.reduce((a, b) => a + b, 0) / n).toFixed(2), p95: +t[Math.floor(n * 0.95)]!.toFixed(2) };
};
/** Draws each live target alone in white and compares every pixel with the hit test. Counts pixels where they disagree. */
const silhouette = (): Record<string, unknown>[] => {
  const R = range as any, gl = cv.getContext('webgl2')!, out: Record<string, unknown>[] = [], white = new MeshBasicMaterial({ color: 0xffffff, fog: false, side: DoubleSide }), bg = R.scene.fog;
  range.step(0); range.step(0);
  const kids = R.scene.children.map((c: any) => [c, c.visible] as const), mesh = R.targets.live.map((t: any) => [t.mesh, t.mesh.visible] as const);
  for (const [c] of kids) c.visible = c === R.targets.group; R.scene.overrideMaterial = white; R.scene.fog = null;
  for (const p of range.probe()) {
    if (p.down || !p.born || p.kind === 'golden') continue;
    for (const [m] of mesh) m.visible = m === p.t.mesh;
    R.renderer.render(R.scene, R.cam);
    const s = Math.ceil(p.r * 2.2), dpr = cv.width / R.w, x0 = Math.round(p.x - s), y0 = Math.round(p.y - s), px = new Uint8Array(cv.width * cv.height * 4);
    gl.readPixels(0, 0, cv.width, cv.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let seenNoHit = 0, hitNoSee = 0, area = 0, far = 0;
    for (let y = y0; y < y0 + 2 * s; y++) for (let x = x0; x < x0 + 2 * s; x++) {
      if (x < 0 || y < 0 || x >= R.w || y >= R.h) continue;
      const at = (Math.floor(cv.height - (y + 0.5) * dpr) * cv.width + Math.floor((x + 0.5) * dpr)) * 4;
      R.px = x + 0.5; R.py = y + 0.5; R.aim();
      const see = px[at]! > 127, hit = R.targets.pick(R.o, R.d, 1 / R.focal, (t: unknown) => t === p.t) !== null;
      if (see) area++; if (see && !hit) seenNoHit++; if (hit && !see) { hitNoSee++; R.aim(); if (!R.targets.pick(R.o, R.d, -1.2 / R.focal, (t: unknown) => t === p.t)) continue; far++; }
    }
    out.push({ kind: p.kind, r: Math.round(p.r), area, seenNoHit, hitNoSee, hitFarFromEdge: far });
  }
  for (const [c, v] of kids) c.visible = v; for (const [m, v] of mesh) m.visible = v; R.scene.overrideMaterial = null; R.scene.fog = bg; white.dispose();
  return out;
};
const failed: unknown[] = [];
/** Real pointer clicks: dead centre, near the edge, and just outside. */
const clicks = (): Record<string, string> => {
  const o: Record<string, string> = {};
  for (const [name, f] of [['centre', 0], ['edge', 0.85], ['outside', 1.45]] as const) {
    let ok = 0, n = 0;
    for (let k = 0; k < 60; k++) {
      for (let i = 0; i < 20; i++) range.step(1 / 30);
      const all = range.probe().filter((p) => p.born && !p.down && p.kind !== 'balloon' && p.kind !== 'golden' && p.x > 40 && p.x < host.clientWidth - 40), p = all[k % (all.length || 1)];
      if (!p) continue;
      const x = p.x + p.r * f * (k % 2 ? 1 : -1), a = { ...count };
      if (f > 1 && range.probe().some((q) => q.t !== p.t && Math.hypot(q.x - x, q.y - p.y) < q.r * 2.4)) continue;
      send('pointermove', x, p.y); send('pointerdown', x, p.y); send('pointerup', x, p.y); n++;
      if (f > 1 ? count.hit === a.hit : count.hit === a.hit + 1) ok++; else failed.push({ name, kind: p.kind, x, y: p.y, r: p.r, d: count.hit - a.hit, near: range.probe().filter((q) => Math.hypot(q.x - x, q.y - p.y) < q.r * 3).map((q) => [q.kind, q.x | 0, q.y | 0, q.r | 0]) });
    }
    o[name] = `${ok}/${n}`;
  }
  return o;
};
/** Drive frames by timer when the pane throttles animation frames. */
let ticker = 0;
const drive = (on: boolean): void => { clearInterval(ticker); ticker = 0; range.setPaused(false); if (on) { cancelAnimationFrame((range as unknown as { raf: number }).raf); let last = performance.now(); ticker = window.setInterval(() => { const n = performance.now(), d = (n - last) / 1000; last = n; range.step(Math.min(0.1, d)); if (bot) play(); }, 8); } };
Object.assign(window, { dev: { failed, bench, silhouette, clicks, drive, range, api, settings, count, results, send, set, setZone, setHelpers, drills: DRILLS, AIMERS, host,
  bot: (n: number | null) => { cancelAnimationFrame(bot); bot = 0; target = null; if (n !== null) { aimer = AIMERS[n]!; bot = requestAnimationFrame(play); } } } });
